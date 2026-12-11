import getMongoClient from "../mongoDb/client.js";

export const getStoreWasRewards = async (dbName, collectionName, program) => {
  const client = await getMongoClient();
  const database = client.db(dbName);
  const collection = database.collection(collectionName);

  const existingStoreData = await collection.aggregate([
    { $match: { "offers.program": program } },
    { $addFields: {
        programHistory: {
          $first: { 
            $filter: { 
              input: "$offerHistory", 
              cond: { $eq: ["$$this.program", program] } 
            } 
          }
        }
    }},
    { $project: {
        storeId: 1,
        sortedRewards: { $sortArray: { input: "$programHistory.offers.reward", sortBy: 1 } }
    }},
    { $project: {
        storeId: 1,
        wasReward: {
          $let: {
            vars: { 
              midIndex: { $floor: { $divide: [{ $size: { $ifNull: ["$sortedRewards", []] } }, 2] } } 
            },
            in: { $arrayElemAt: ["$sortedRewards", "$$midIndex"] }
          }
        }
    }}
  ]).toArray();

  // Convert the results into a Map for instant lookups in your scrapers
  const wasRewardMap = new Map();
  existingStoreData.forEach(store => {
    if (store.wasReward !== undefined && store.wasReward !== null) {
      wasRewardMap.set(store.storeId, store.wasReward);
    }
  });

  return wasRewardMap;
}