// Public guide references checked against Size.ly's directory on 2026-12-07.
// Links only: these entries do not supply size values or matching equivalences.
import {brandKey} from './listingSizes.mjs';
export const SIZELY_DIRECTORY_URL='https://www.size.ly/size-chart';
export const SIZELY_BRAND_GUIDES=[
  {
    "brand": "Adidas",
    "url": "https://www.size.ly/size-chart/adidas"
  },
  {
    "brand": "Aeropostale",
    "url": "https://www.size.ly/size-chart/aeropostale"
  },
  {
    "brand": "ASOS",
    "url": "https://www.size.ly/size-chart/asos"
  },
  {
    "brand": "Birkenstock",
    "url": "https://www.size.ly/size-chart/birkenstock"
  },
  {
    "brand": "Chico's",
    "url": "https://www.size.ly/size-chart/chicos"
  },
  {
    "brand": "Converse",
    "url": "https://www.size.ly/size-chart/converse"
  },
  {
    "brand": "Crocs",
    "url": "https://www.size.ly/size-chart/crocs"
  },
  {
    "brand": "Fabletics",
    "url": "https://www.size.ly/size-chart/fabletics"
  },
  {
    "brand": "Fashion Nova",
    "url": "https://www.size.ly/size-chart/fashion-nova"
  },
  {
    "brand": "Forever 21",
    "url": "https://www.size.ly/size-chart/forever-21"
  },
  {
    "brand": "Gap",
    "url": "https://www.size.ly/size-chart/gap"
  },
  {
    "brand": "Gildan",
    "url": "https://www.size.ly/size-chart/gildan"
  },
  {
    "brand": "Golden Goose",
    "url": "https://www.size.ly/size-chart/golden-goose"
  },
  {
    "brand": "Gucci",
    "url": "https://www.size.ly/size-chart/gucci"
  },
  {
    "brand": "Hanna Andersson",
    "url": "https://www.size.ly/size-chart/hanna-andersson"
  },
  {
    "brand": "J.Crew",
    "url": "https://www.size.ly/size-chart/j-crew"
  },
  {
    "brand": "Levi's",
    "url": "https://www.size.ly/size-chart/levis"
  },
  {
    "brand": "Louis Vuitton",
    "url": "https://www.size.ly/size-chart/louis-vuitton"
  },
  {
    "brand": "Lululemon",
    "url": "https://www.size.ly/size-chart/lululemon"
  },
  {
    "brand": "Madewell",
    "url": "https://www.size.ly/size-chart/madewell"
  },
  {
    "brand": "New Balance",
    "url": "https://www.size.ly/size-chart/new-balance"
  },
  {
    "brand": "New Era",
    "url": "https://www.size.ly/size-chart/new-era"
  },
  {
    "brand": "Nike",
    "url": "https://www.size.ly/size-chart/nike"
  },
  {
    "brand": "The North Face",
    "url": "https://www.size.ly/size-chart/north-face"
  },
  {
    "brand": "Old Navy",
    "url": "https://www.size.ly/size-chart/old-navy"
  },
  {
    "brand": "Puma",
    "url": "https://www.size.ly/size-chart/puma"
  },
  {
    "brand": "Rhoback",
    "url": "https://www.size.ly/size-chart/rhoback"
  },
  {
    "brand": "Skims",
    "url": "https://www.size.ly/size-chart/skims"
  },
  {
    "brand": "Stride Rite",
    "url": "https://www.size.ly/size-chart/stride-rite"
  },
  {
    "brand": "UGG",
    "url": "https://www.size.ly/size-chart/ugg"
  },
  {
    "brand": "Under Armour",
    "url": "https://www.size.ly/size-chart/under-armour"
  },
  {
    "brand": "Uniqlo",
    "url": "https://www.size.ly/size-chart/uniqlo"
  },
  {
    "brand": "Vans",
    "url": "https://www.size.ly/size-chart/vans"
  },
  {
    "brand": "Victoria Secret",
    "url": "https://www.size.ly/size-chart/victoria-secret"
  },
  {
    "brand": "Yeezy",
    "url": "https://www.size.ly/size-chart/yeezy"
  },
  {
    "brand": "Zara",
    "url": "https://www.size.ly/size-chart/zara"
  }
];
const aliases={victoriassecret:'victoriasecret',thenorthface:'thenorthface',northface:'thenorthface',levistrauss:'levis',aeropostale:'aeropostale'};
export function sizelyBrandGuide(brand) {
 const key=brandKey(brand), canonical=aliases[key]||key;
 return SIZELY_BRAND_GUIDES.find(entry=>brandKey(entry.brand)===canonical)||null;
}
export function sizeChartSourceLabel(url) {
 if(!url)return '';
 try {const host=new URL(url).hostname;
  if(host==='size.ly'||host.endsWith('.size.ly'))return 'Size.ly size guide';
  if(host==='nordstrom.com'||host.endsWith('.nordstrom.com'))return 'Size conversion reference';
 }catch{return 'Size chart reference';}
 return 'Official size chart';
}
