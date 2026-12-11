import getMongoClient from "./client.js";
import { updateOfferHistory } from "../functions/updateOfferHistory.js";
import { generateDateStamp } from "../functions/generateDateStamp.js"; 
import { logMemoryUsage } from "../functions/logMemoryUsage.js";

const dbInsert = async (dbName, collectionName, program, storeOffers) => {

  logMemoryUsage(`dbInsert:start:${program}`);
  const client = await getMongoClient();
  const database = client.db(dbName); 
  const collection = database.collection("storeOffers"); //* change "storeOffers" to collectionName if reverting

  const platformNames = { 
    qantas: "Qantas Shopping",
    velocity: "Velocity eStore",
    emirates: "Emirates Miles Mall",
    united: "United MileagePlus Shopping",
    amex: "MyAmexShop",
    cashrewards: "Cashrewards",
    shopback: "ShopBack",
    kickback: "Kickback",
    topcashback: "TopCashback",
    simplybestcoupons: "Simply Best Coupons",
    growmymoney: "Finder Shopping",
    passport: "Passport Rewards",
    cashbackaustralia: "Cashback Australia",
    kick: "Kick Cashback",
  }
  
  // Used to batch the bulkWrite operations to reduce memory usage and improve performance
  const chunkArray = (array, size) => {
    const chunkedArr = [];
    for (let i = 0; i < array.length; i += size) {
      chunkedArr.push(array.slice(i, i + size));
    }
    return chunkedArr;
  };
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  // Function to calculate the size of a variable in bytes
  function getSizeInBytes(variable) {
    const str = typeof variable === 'string' 
      ? variable 
      : JSON.stringify(variable);
    
    // Returns the exact size of the string representation in bytes
    return new TextEncoder().encode(str).length;
  }

  try {

    const todayStr = generateDateStamp();

    // const storeIds = storeOffers.map(storeOffer => storeOffer.storeId);

    // const existingStores = await collection.find({storeId: {$in: storeIds}}).toArray();
    // const existingStoreIds = existingStores.map(existingStore => existingStore.storeId);

    const storeIdsSet = new Set(storeOffers.map(offer => offer.storeId));
    const existingStores = await collection.find({ storeId: { $in: Array.from(storeIdsSet) } }, { projection: { offerHistory: 0 } }).toArray();
    const existingStoreIdsSet = new Set(existingStores.map(store => store.storeId));

    const storeOffersMap = new Map();
    storeOffers.forEach(offer => storeOffersMap.set(offer.storeId, offer));

    const updatedStores = existingStores.map(existingStore => {
      const storeOffer = storeOffersMap.get(existingStore.storeId);
      storeOffer.programName = platformNames[program];
      const updatedOffers = [...existingStore.offers.filter(offer => offer.program != storeOffer.program), storeOffer] 
      const updatedCategories = updatedOffers.filter(updatedOffer => updatedOffer.categories).map(updatedOffer => updatedOffer.categories).flat();

      const highestOffer = updatedOffers?.sort((a, b) => (a.isBonusPointsOnly && a.rewardType === "points" ? (a.reward / 100) : a.reward) - (b.isBonusPointsOnly && b.rewardType === "points"  ? (b.reward / 100) : b.reward)).slice().pop();
      const highestReward = highestOffer.reward;
      const highestRewardType = highestOffer.rewardType;
      const highestRewardIsBonusPointsOnly = highestOffer.isBonusPointsOnly;
      const highestRewardIsUpTo = highestOffer.isUpTo;
      const highestWasRewardDiff = updatedOffers?.sort((a, b) => a.wasRewardDiff - b.wasRewardDiff).slice().pop()?.wasRewardDiff || 0;

      const uniqueCategoriesMap = new Map();
      updatedCategories.forEach(cat => uniqueCategoriesMap.set(cat.catId, cat));
      const filteredCategories = Array.from(uniqueCategoriesMap.values());

      return {
        ...existingStore,
        offers: updatedOffers,
        categories: filteredCategories,
        highestReward: highestReward,
        highestRewardType: highestRewardType,
        highestWasRewardDiff: highestWasRewardDiff,
        highestRewardIsBonusPointsOnly: highestRewardIsBonusPointsOnly,
        highestRewardIsUpTo: highestRewardIsUpTo,
        containsCashbackOffer: updatedOffers.some(offer => offer.rewardType === "cashback"),
        containsPointsOffer: updatedOffers.some(offer => offer.rewardType === "points"),
        markedForDeletion: false
      }
    });

    const newStores = storeOffers.filter(storeOffer => !existingStoreIdsSet.has(storeOffer.storeId)).map(storeOffer => {
      const highestReward = storeOffer.reward;
      const highestRewardType = storeOffer.rewardType;
      const highestWasRewardDiff = storeOffer.wasRewardDiff || 0;
      const highestRewardIsBonusPointsOnly = storeOffer.isBonusPointsOnly;
      const highestRewardIsUpTo = storeOffer.isUpTo;
      const platformName = platformNames[program];

      const initialHistory = [{ 
        program: program, 
        rewardMeta: {
          rewardType: storeOffer.rewardType,
          isUpTo: storeOffer.isUpTo,
          isBonusPointsOnly: storeOffer.isBonusPointsOnly
        },
        offers: [{ date: todayStr, reward: storeOffer.reward }] 
      }];


      const newStore = {
        storeId: storeOffer.storeId,
        name: storeOffer.storeName,
        categories: storeOffer.categories || [],
        containsPointsOffer: storeOffer.rewardType === "points",
        containsCashbackOffer: storeOffer.rewardType === "cashback",
        offers: [storeOffer],
        offerHistory: initialHistory,
        highestReward: highestReward,
        highestRewardType: highestRewardType,
        highestWasRewardDiff: highestWasRewardDiff,
        highestRewardIsBonusPointsOnly: highestRewardIsBonusPointsOnly,
        highestRewardIsUpTo: highestRewardIsUpTo,
        markedForDeletion: false
      }
      return newStore;
    });

    console.log("Updating " + updatedStores.length + " existing stores");

    const updateStatement = updatedStores.map(store => {
      const storeOffer = storeOffersMap.get(store.storeId);
      const currentOffer = store.offers.find(o => o.program === program);
      const subCatUpdates = storeOffer?.subCatOffers || [];

      // Build the base $set object for standard fields and main offerHistory
      const setFields = {
        offers: store.offers,
        categories: store.categories,
        highestReward: store.highestReward,
        highestRewardType: store.highestRewardType,
        highestWasRewardDiff: store.highestWasRewardDiff,
        highestRewardIsBonusPointsOnly: store.highestRewardIsBonusPointsOnly,
        highestRewardIsUpTo: store.highestRewardIsUpTo,
        containsCashbackOffer: store.containsCashbackOffer,
        containsPointsOffer: store.containsPointsOffer,
        markedForDeletion: false,
        
        // 1. Main Offer History Logic
        offerHistory: {
          $let: {
            vars: {
              programExists: { $in: [program, { $ifNull: ["$offerHistory.program", []] }] }
            },
            in: {
              $cond: {
                if: "$$programExists",
                then: {
                  $map: {
                    input: "$offerHistory",
                    as: "history",
                    in: {
                      $cond: {
                        if: { $eq: ["$$history.program", program] },
                        then: {
                          program: program,
                          rewardMeta: {
                            rewardType: currentOffer.rewardType,
                            isUpTo: currentOffer.isUpTo,
                            isBonusPointsOnly: currentOffer.isBonusPointsOnly
                          },
                          offers: {
                            $let: {
                              vars: {
                                lastOffer: { $arrayElemAt: ["$$history.offers", -1] },
                                allExceptLast: { $slice: ["$$history.offers", { $subtract: [{ $size: "$$history.offers" }, 1] }] }
                              },
                              in: {
                                $cond: {
                                  if: { $eq: ["$$lastOffer.date", todayStr] },
                                  then: {
                                    $concatArrays: [
                                      "$$allExceptLast",
                                      [{ date: todayStr, reward: { $max: ["$$lastOffer.reward", currentOffer.reward] } }]
                                    ]
                                  },
                                  else: {
                                    $slice: [
                                      { $concatArrays: ["$$history.offers", [{ date: todayStr, reward: currentOffer.reward }]] },
                                      -90
                                    ]
                                  }
                                }
                              }
                            }
                          }
                        },
                        else: "$$history"
                      }
                    }
                  }
                },
                else: {
                  $concatArrays: [
                    { $ifNull: ["$offerHistory", []] },
                    [{ 
                      program: program, 
                      rewardMeta: {
                        rewardType: currentOffer.rewardType,
                        isUpTo: currentOffer.isUpTo,
                        isBonusPointsOnly: currentOffer.isBonusPointsOnly
                      },
                      offers: [{ date: todayStr, reward: currentOffer.reward }] 
                    }]
                  ]
                }
              }
            }
          }
        }
      };

      // 2. Conditionally include Subcategory history updates only if subCatUpdates has items
      if (subCatUpdates.length > 0) {
        // REMOVE THIS LINE: 
        // setFields.subCatOffers = subCatUpdates; 

        // Keep this part, as subCatOfferHistory belongs at the root level:
        setFields.subCatOfferHistory = {
          $reduce: {
            input: subCatUpdates,
            initialValue: { $ifNull: ["$subCatOfferHistory", []] },
            in: {
              $let: {
                vars: {
                  currentSubCatId: "$$this.subCatId",
                  currentReward: "$$this.reward",
                  subCatExists: { $in: ["$$this.subCatId", { $ifNull: ["$$value.subCatId", []] }] }
                },
                in: {
                  $cond: {
                    if: { $not: "$$subCatExists" },
                    then: {
                      $concatArrays: [
                        "$$value",
                        [{
                          subCatId: "$$currentSubCatId",
                          programs: [{
                            program: program,
                            offers: [{ date: todayStr, reward: "$$currentReward" }]
                          }]
                        }]
                      ]
                    },
                    else: {
                      $map: {
                        input: "$$value",
                        as: "subCatHistory",
                        in: {
                          $cond: {
                            if: { $eq: ["$$subCatHistory.subCatId", "$$currentSubCatId"] },
                            then: {
                              subCatId: "$$subCatHistory.subCatId",
                              programs: {
                                $let: {
                                  vars: {
                                    progExists: { $in: [program, { $ifNull: ["$$subCatHistory.programs.program", []] }] }
                                  },
                                  in: {
                                    $cond: {
                                      if: { $not: "$$progExists" },
                                      then: {
                                        $concatArrays: [
                                          { $ifNull: ["$$subCatHistory.programs", []] },
                                          [{
                                            program: program,
                                            offers: [{ date: todayStr, reward: "$$currentReward" }]
                                          }]
                                        ]
                                      },
                                      else: {
                                        $map: {
                                          input: "$$subCatHistory.programs",
                                          as: "progHistory",
                                          in: {
                                            $cond: {
                                              if: { $eq: ["$$progHistory.program", program] },
                                              then: {
                                                program: program,
                                                offers: {
                                                  $let: {
                                                    vars: {
                                                      lastOffer: { $arrayElemAt: ["$$progHistory.offers", -1] },
                                                      allExceptLast: { $slice: ["$$progHistory.offers", { $subtract: [{ $size: "$$progHistory.offers" }, 1] }] }
                                                    },
                                                    in: {
                                                      $cond: {
                                                        if: { $eq: ["$$lastOffer.date", todayStr] },
                                                        then: {
                                                          $concatArrays: [
                                                            "$$allExceptLast",
                                                            [{ date: todayStr, reward: { $max: ["$$lastOffer.reward", "$$currentReward"] } }]
                                                          ]
                                                        },
                                                        else: {
                                                          $slice: [
                                                            { $concatArrays: ["$$progHistory.offers", [{ date: todayStr, reward: "$$currentReward" }]] },
                                                            -90
                                                          ]
                                                        }
                                                      }
                                                    }
                                                  }
                                                }
                                              },
                                              else: "$$progHistory"
                                            }
                                          }
                                        }
                                      }
                                    }
                                  }
                                }
                              }
                            },
                            else: "$$subCatHistory"
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        };
      }

      return { 
        updateOne: {
          filter: { "storeId": store.storeId },
          update: [
            {
              $set: setFields
            }
          ]
        } 
      };
    });

    if (updateStatement.length > 0) {
      const batches = chunkArray(updateStatement, 250); 
      for (const batch of batches) {
        await collection.bulkWrite(batch);
        await sleep(50); // Allows garbage collection to occur and reduces memory usage
      }
    }

    console.log("Inserting " + newStores.length + " new stores");

    if (newStores.length > 0) {
      const batches = chunkArray(newStores, 250);
      for (const batch of batches) {
        const insertStatement = batch.map(store => {
          return { 
            insertOne: store
          }
        })

        await collection.bulkWrite(insertStatement);
        await sleep(50); // Allows garbage collection to occur and reduces memory usage
      }
    }

    // Delete any orphan offers

    const allProgramStores = await collection.find({ "offers.program" : program }).toArray();

    const orphanOffers = allProgramStores.filter(store => !storeIdsSet.has(store.storeId));

    const removeOfferStatement = orphanOffers.map(({_id, ...store}) => {
      return { updateOne: {
        "filter": { "storeId": store.storeId },
        "update": { $pull: { "offers" : { "program" : program}} }
      } }
    });

    if (removeOfferStatement.length > 0) {
      const batches = chunkArray(removeOfferStatement, 250);
      console.log("removeOfferStatement batches: ", batches.length)
      for (const batch of batches) {
        await collection.bulkWrite(batch);
        await sleep(50); // Allows garbage collection to occur and reduces memory usage
      }
    }

    // Mark orphan stores for deletion

    const orphanStores = orphanOffers.filter(store => !store.offers || store.offers.length < 2);
    const orphanStoresWithNoMark = orphanStores.filter(store => !store.markedForDeletion);

    const setForDeletionStatement = orphanStoresWithNoMark.map(store => {
        var nowPlus60Days = new Date();
        nowPlus60Days.setDate(nowPlus60Days.getDate() + 60);

        return { 
            updateOne: {
              filter: { storeId: store.storeId },
              update: { $set: { markedForDeletion: nowPlus60Days } }
            } 
        };
    })

    console.log("Marking " + setForDeletionStatement.length + " stores for deletion");
    if (setForDeletionStatement.length > 0)   {
      console.log("setForDeletionStatement: ", setForDeletionStatement)
      const batches = chunkArray(setForDeletionStatement, 250);
      for (const batch of batches) {
        await collection.bulkWrite(batch);
        await sleep(50); // Allows garbage collection to occur and reduces memory usage
      }
    }

    // Delete any orphan stores

    var now = new Date();
    const orphanStoresWithMarkPastDeadline = orphanStores.filter(store => {
      return store.markedForDeletion && store.markedForDeletion < now});

    const deleteStatement = orphanStoresWithMarkPastDeadline.map(store => {
      return { 
        deleteOne: {"filter":  { storeId: store.storeId }}
      }
    })

    console.log("Deleting " + deleteStatement.length + " orphan stores");
    if (deleteStatement.length > 0)   {
      console.log("deleteStatement: ", deleteStatement)
      const batches = chunkArray(deleteStatement, 250);
      for (const batch of batches) {
        await collection.bulkWrite(batch);
        await sleep(50); // Allows garbage collection to occur and reduces memory usage
      }
    }

    console.log("DB Insert Complete");
    logMemoryUsage(`dbInsert:complete:${program}`);

  } catch (err) {
    console.error(`Something went wrong trying to insert the new documents: ${err}\n`);
  }

}

export default dbInsert;
// exports.dbInsert = dbInsert;\


