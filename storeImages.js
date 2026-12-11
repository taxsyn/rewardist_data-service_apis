import fs from 'fs';
import https from 'https';
import { generateStoreId, getStoreIdReplaceList } from './functions/generateStoreId.js';
import getMongoClient from './mongoDb/client.js';

const getStoreLogosCashrewards = async () => {
    const response = await fetch("https://api-prod.cashrewards.com.au/api/v1/merchants/all-stores?limit=3000&offset=0");
    const storeResponse = await response.json();
    const storeData = storeResponse.Data;

    const storeIdReplaceList = await getStoreIdReplaceList();
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    const download = async (imageUrls, storeIds) => {
        for (const [index, value] of imageUrls.entries()) {

          await sleep(50);
        
            const file = fs.createWriteStream(`./store-logos/store-${storeIds[index]}.png`);

            https.get(value, response => {
              response.pipe(file);
            
              file.on('finish', () => {
                file.close();
                console.log(`Image downloaded as ${storeIds[index]}`);
              });
            }).on('error', err => {
              console.error(`Error downloading image: ${err}`);
            });
        }
    }

    const imageUrls = storeData.map(store => 'https:' + store.LogoUrl);
    // const imageUrls = storeData.map(store => 'https://cdn.cashrewards.com/' + store.HyphenatedString + '.png');

    console.log("🚀 ~ getStoreLogosCashrewards ~ imageUrls:", imageUrls)
    const storeIds = storeData.map(store => generateStoreId(store.Name, storeIdReplaceList));

    download(imageUrls, storeIds);
}

// getStoreLogosCashrewards();


const getStoreLogosPassport = async () => {

    for (let page = 1; page <= 20; page++) {

    const response = await fetch(`https://rzskiaobtycjgjtzlepb.supabase.co/functions/v1/merchants?page_size=100&page=${page}&sort_by=merchant_name&sort_order=asc&country_code=AU`);
    const responseStores = await response.json();
    const storeData = responseStores.data;
    const storesWithImages = storeData.filter(store => store.images)

    const storeIdReplaceList = await getStoreIdReplaceList();
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    const download = async (imageUrls, storeIds) => {
        for (const [index, value] of imageUrls.entries()) {

          await sleep(50);
        
            const file = fs.createWriteStream(`./store-logos/store-${storeIds[index]}.png`);

            https.get(value, response => {
              response.pipe(file);
            
              file.on('finish', () => {
                file.close();
                console.log(`Image downloaded as ${storeIds[index]}`);
              });
            }).on('error', err => {
              console.error(`Error downloading image: ${err}`);
            });
        }
    }

    const preferredOrder = ['LOGORECT', 'LOGO', 'LOGOTRANPARENT'];

    const imageUrls = storesWithImages.map(store => store.images.sort((a, b) => {
      const indexA = preferredOrder.indexOf(a.kind);
      const indexB = preferredOrder.indexOf(b.kind);

      // If both elements are in the preferredOrder list, sort by their index in that list
      if (indexA !== -1 && indexB !== -1) {
        return indexA - indexB;
      }

      // If only 'a' is in the preferredOrder list, 'a' comes first
      if (indexA !== -1) {
        return -1;
      }

      // If only 'b' is in the preferredOrder list, 'b' comes first
      if (indexB !== -1) {
        return 1;
      }

      // If neither are in the preferredOrder list, maintain original relative order (or apply a secondary sort)
      // For simplicity, we can let the default string comparison handle it here, or return 0
      return new String(a).localeCompare(new String(b)); // Or return 0 to maintain relative order
    })[0]?.url);

    console.log("🚀 ~ getStoreLogosCashrewards ~ imageUrls:", imageUrls)
    const storeIds = storesWithImages.map(store => generateStoreId(store.name, storeIdReplaceList));


    download(imageUrls, storeIds);

    if (page === responseStores.meta.pagination.page_count) {
      console.log("page limit reached");
      break;
    }
  }
}

const getStoreLogosKick = async () => {

    const fetchAllRecords = async () => {
      let storeData = [];
      let hasMore = true;
      let offset = 0; 
      const limit = 200; //200

      const baseUrl = 'https://kickpay.co/api/external/rewardist/stores';

      try {
        while (hasMore) {
          const url = `${baseUrl}?limit=${limit}&offset=${offset}`;
          
          const response = await fetch(url, {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
              'X-API-Key': process.env.KICK_API_KEY
            }
          });

          if (!response.ok) {
            throw new Error(`API error: ${response.status} ${response.statusText}`);
          }

          const data = await response.json();

          storeData.push(...data.stores); 
          hasMore = data.pagination.hasMore;
          offset += limit; 
        }

        storeData = storeData.filter(store => store.rate && store.rate.value > 0);

        return storeData;

      } catch (error) {
        console.error("Failed to fetch data:", error);
        throw error;
      }
    }

    fetchAllRecords().then(async storeData => {
      const storeIdReplaceList = await getStoreIdReplaceList();
      const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

      const download = async (imageUrls, storeIds) => {
        for (const [index, url] of imageUrls.entries()) {
            const storeId = storeIds[index];
            console.log(`Downloading image for store ID: ${storeId} from URL: ${url}`);

            await sleep(50); // Assuming sleep() is defined elsewhere in your script

            try {
              const response = await fetch(url);
              
              if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
              }

              // 1. Determine the correct file extension from the headers
              const contentType = response.headers.get('content-type') || '';
              let ext = '.png'; // Default fallback
              
              if (contentType.includes('image/jpeg')) ext = '.jpg';
              else if (contentType.includes('image/webp')) ext = '.webp';
              else if (contentType.includes('image/x-icon') || contentType.includes('image/vnd.microsoft.icon')) ext = '.ico';
              else if (contentType.includes('image/svg')) ext = '.svg';
              else if (contentType.includes('image/gif')) ext = '.gif';

              // 2. Convert the response to a buffer and save it
              const arrayBuffer = await response.arrayBuffer();
              const buffer = Buffer.from(arrayBuffer);
              const fileName = `./store-logos/store-${storeId}${ext}`;

              fs.writeFileSync(fileName, buffer);
              console.log(`Image downloaded as ${fileName}`);

            } catch (err) {
              console.error(`Error downloading image for ${storeId}: ${err.message}`);
            }
        }
      }

      const storesWithImages = storeData.filter(store => store.logoUrl);
      const imageUrls = storesWithImages.map(store => store.logoUrl);
      const storeIds = storesWithImages.map(store => generateStoreId(store.merchantName, storeIdReplaceList));

      download(imageUrls, storeIds);

    })
  
}

// To use uncomment function call below and run node --env-file=.env storeImages.js
const getStoreLogos = async () => {

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const download = async (imageUrls, storeIds) => {
    for (const [index, url] of imageUrls.entries()) {
        const storeId = storeIds[index];
        console.log(`Downloading image for store ID: ${storeId} from URL: ${url}`);

        await sleep(50); // Assuming sleep() is defined elsewhere in your script

        try {
          const response = await fetch(url);
          
          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }

          let ext = '.png'; // Default fallback
          
          const arrayBuffer = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const fileName = `./store-logos/store-${storeId}${ext}`;

          fs.writeFileSync(fileName, buffer);
          console.log(`Image downloaded as ${fileName}`);

        } catch (err) {
          console.error(`Error downloading image for ${storeId}: ${err.message}`);
        }
    }
  }

 try {
    const client = await getMongoClient();  
    await client.connect();
    const database = client.db("pointassistant-main");
    const collection = database.collection("storeOffers");

    // 2. Return ONLY the offers array elements where logoUrl exists (Aggregation)
    console.log("\n--- Fetching Individual Offers ---");
    const pipeline = [
      // Stage 1: Filter documents to speed up processing
      { $match: { "offers.logoUrl": { $exists: true } } },
      // Stage 2: Flatten the offers array
      { $unwind: "$offers" },
      // Stage 3: Filter out individual offers missing the logoUrl
      { $match: { "offers.logoUrl": { $exists: true } } },
      // Stage 4: Project just the offer object
      { $project: { _id: 0, offer: "$offers" } }
    ];

    const aggregateResult = await collection.aggregate(pipeline).toArray();
    const allOffers = aggregateResult.map(item => item.offer);
    
    console.log(allOffers.length, "offers fetched from the database");

    const programPriority = {
      velocity: 1,
      shopback: 2,
      growmymoney: 3
    };

    // Helper function to handle programs not in the preferred list
    const getPriority = (program) => programPriority[program] || Infinity;

    // 2. Reduce down to unique stores
    const uniqueStores = Object.values(
      allOffers.reduce((acc, current) => {
        const existing = acc[current.storeId];

        // If the store isn't in the accumulator yet, OR the current item 
        // has a better (lower) priority score than the stored one, replace it.
        if (!existing || getPriority(current.program) < getPriority(existing.program)) {
          acc[current.storeId] = current;
        }

        return acc;
      }, {})
    );

    console.log("🚀 ~ getStoreLogos ~ uniqueStores.length:", uniqueStores.length)
    // console.log("🚀 ~ getStoreLogos ~ uniqueStores:", uniqueStores)

    const imageUrls = uniqueStores.map(store => store.logoUrl);
    const storeIds = uniqueStores.map(store => store.storeId);

    download(imageUrls, storeIds);

  } catch (error) {
    console.error("Error fetching offers:", error);
  }




      // const storesWithImages = storeData.filter(store => store.logoUrl);
      // const imageUrls = storesWithImages.map(store => store.logoUrl);
      // const storeIds = storesWithImages.map(store => generateStoreId(store.merchantName, storeIdReplaceList));

      // download(imageUrls, storeIds);

  
}

// getStoreLogos()