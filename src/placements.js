// No SDK, network access, identifiers or reward authority in this module.
// A future reviewed integration can request placement names only.
const pages=new Set(['home','about','modes','records']);
export function placements({page,state,mode,coins=0,consent=false,approved=false,verification=false}){
  if(approved!==true||consent!==true)return [];
  if(pages.has(page)&&state==='menu')return ['banner','sidebar'];
  if(page!=='play'||state!=='over'||!['infinite','night','storm'].includes(mode))return [];
  const offers=['interstitial'];
  if(verification===true){
    offers.push('continue');
    if(Number.isSafeInteger(coins)&&coins>0)offers.push('doubleCoins');
  }
  return offers;
}
