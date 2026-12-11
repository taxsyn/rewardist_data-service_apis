import getMongoClient from "../mongoDb/client.js";

export const getSubCatWasRewards = async (dbName, collectionName, program) => {
  const client = await getMongoClient();
  const database = client.db(dbName);
  const collection = database.collection(collectionName);

  const result = await collection.aggregate([
    { $match: { "subCatOfferHistory.programs.program": program } },
    { $unwind: "$subCatOfferHistory" },
    { $unwind: "$subCatOfferHistory.programs" },
    { $match: { "subCatOfferHistory.programs.program": program } },
    { $project: {
        storeId: 1,
        subCatId: "$subCatOfferHistory.subCatId",
        sortedRewards: { $sortArray: { input: "$subCatOfferHistory.programs.offers.reward", sortBy: 1 } }
    }},
    { $project: {
        storeId: 1,
        subCatId: 1,
        wasReward: {
          $let: {
            vars: { 
              midIndex: { $floor: { $divide: [{$size: { $ifNull: ["$sortedRewards", []] } }, 2] } } 
            },
            in: { $arrayElemAt: ["$sortedRewards", "$$midIndex"] }
          }
        }
    }}
  ]).toArray();

  // Map using a composite key: "storeId:subCatId" -> wasReward
  const wasRewardMap = new Map();
  result.forEach(item => {
    if (item.wasReward !== undefined && item.wasReward !== null) {
      wasRewardMap.set(`${item.storeId}:${item.subCatId}`, item.wasReward);
    }
  });

  return wasRewardMap;
};