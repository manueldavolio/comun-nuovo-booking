import {context} from "../centri/hub.mjs";
import {readCatalog} from "./catalog.mjs";
import {published,localClub} from "./venues.mjs";

// Separate opt-in list. A newly approved venue is never automatically advertised.
const fields=new Map([
  ["2dde6968-69ff-4efc-853e-9a58eb25e6ce","Palazzetto"],
  ["63e4d3bb-b89e-4714-b446-0cc927020553","Tendone"]
]);
export async function bgtAvailability(store,clock=context()){
  const row=await store.load(localClub),result={updatedAt:clock.now,slots:[]};
  if(!published(row?.data)||row.data.id!==localClub)return result;
  const source={all:async()=>[row.data],load:async id=>id===localClub?row:null};
  for(let n=0;n<3;n++){
    const date=new Date(Date.parse(clock.today)+n*86400000).toISOString().slice(0,10);
    const data=await readCatalog(source,date,60,clock);
    for(const venue of data.venues){
      for(const field of venue.fields){
        if(!fields.has(field.id)||fields.get(field.id)!==field.name)continue;
        for(const {sport,start,end,total} of field.options){
          if(sport!=="Calcetto"||date+start<=clock.today+clock.time)continue;
          const link=new URLSearchParams({vista:"book",da:"portale",center:localClub,campo:field.id,sport,data:date,ora:start,durata:60,fonte:"bgt"});
          result.slots.push({centerId:localClub,center:venue.name,fieldId:field.id,field:field.name,city:venue.city,
            sport,date,start,end,total,url:"https://tapandplay.it/area?"+link});
        }
      }
    }
  }
  result.slots.sort((x,y)=>(x.date+x.start).localeCompare(y.date+y.start)||x.field.localeCompare(y.field));
  return result;
}
