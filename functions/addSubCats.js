export const addSubCats = (subCatWasRewardsMap, subCats, programSubCats, uniqueStores, store) => {
    // Reduce programSubCats to unique subcategories leaving only the highest reward for each subcategory
    const uniqueProgramSubCats = programSubCats.reduce((acc, current) => {
        const existing = acc.find(item => item.programSubCatName === current.programSubCatName);
        if (!existing || current.programReward > existing.programReward) {
            if (existing) {
                const index = acc.indexOf(existing);
                acc.splice(index, 1);
            }
            acc.push(current);
        }
        return acc;
    }, []);

    // for (let programSubCat of uniqueProgramSubCats) {
    //     const currentSubCat = subCats.subCats.find(subCat => 
    //         subCat.matchText.some(matchText => 
    //             programSubCat.programSubCatName.toLowerCase().includes(matchText.toLowerCase())
    //         )
    //     );

    for (let subCat of subCats.subCats) {
        const currentProgramSubCat = programSubCats.find(programSubCat =>
            subCat.matchText.some(matchText => 
                programSubCat.programSubCatName.toLowerCase().includes(matchText.toLowerCase())
            )
        )
        
        if (currentProgramSubCat) {
            const storeIndex = uniqueStores.findIndex(uniqueStore => uniqueStore.storeId === store.storeId);
            if (storeIndex >= 0) {
                uniqueStores[storeIndex].subCatOffers = uniqueStores[storeIndex].subCatOffers || [];
                const existingOfferIndex = uniqueStores[storeIndex].subCatOffers.findIndex(offer => offer.subCatId === subCat.subCatId);
                
                const reward = currentProgramSubCat.programReward;
                const programRewardIsBonusPointsOnly = currentProgramSubCat.programRewardIsBonusPointsOnly;
                
                // Instant O(1) lookup using composite key
                const subCatWasReward = subCatWasRewardsMap.get(`${store.storeId}:${subCat.subCatId}`);
                const wasReward = (subCatWasReward !== undefined && subCatWasReward < reward) ? subCatWasReward : null;
                const wasRewardDiff = wasReward ? parseFloat((((reward - wasReward) / wasReward) * 100).toFixed(2)) : 0;

                const subCatOfferObj = {
                    subCatId: subCat.subCatId,
                    reward,
                    programRewardIsBonusPointsOnly,
                    wasReward,
                    wasRewardDiff
                };

                if (existingOfferIndex >= 0) {
                    uniqueStores[storeIndex].subCatOffers[existingOfferIndex] = subCatOfferObj;
                } else {
                    uniqueStores[storeIndex].subCatOffers.push(subCatOfferObj);
                }
            }
        }
    }

    const uniqueStoresIndex = uniqueStores.findIndex(uniqueStore => uniqueStore.storeId === store.storeId);
    return uniqueStores[uniqueStoresIndex];
};