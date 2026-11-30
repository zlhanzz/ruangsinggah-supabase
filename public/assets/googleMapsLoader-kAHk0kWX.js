import{c as i}from"./index-BPGrGN3p.js";/**
 * @license lucide-react v0.575.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const c=[["path",{d:"M4 5h16",key:"1tepv9"}],["path",{d:"M4 12h16",key:"1lakjw"}],["path",{d:"M4 19h16",key:"1djgab"}]],w=i("menu",c);/**
 * @license lucide-react v0.575.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const m=[["path",{d:"M16 7h6v6",key:"box55l"}],["path",{d:"m22 7-8.5 8.5-5-5L2 17",key:"1t1m79"}]],h=i("trending-up",m);/**
 * @license lucide-react v0.575.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const u=[["path",{d:"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1",key:"18etb6"}],["path",{d:"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4",key:"xoc0q4"}]],f=i("wallet",u);let o=null;function y(){if(typeof window>"u")return Promise.reject(new Error("Window is not available"));const a=window.google;if(a!=null&&a.maps)return Promise.resolve(a);if(o)return o;const d="AIzaSyBAsdbPynnAWSRZ_1iQ3hmoCUAnq5VrV7c";return o=new Promise((p,r)=>{const s=document.querySelector('script[data-rs-gmaps-loader="true"], script[src*="maps.googleapis.com/maps/api/js"]'),n=()=>{const t=window.google;return t!=null&&t.maps?(p(t),!0):!1};if(s){if(n())return;s.addEventListener("load",()=>{n()||(o=null,r(new Error("Google Maps SDK dimuat tetapi objek google.maps tidak tersedia")))}),s.addEventListener("error",()=>{o=null,r(new Error("Gagal memuat Google Maps SDK"))});return}const e=document.createElement("script");e.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(d)}&libraries=places,routes,geometry`,e.async=!0,e.defer=!0,e.setAttribute("data-rs-gmaps-loader","true"),e.onload=()=>{if(!n()){let t=0;const l=window.setInterval(()=>{t+=1,n()?window.clearInterval(l):t>=20&&(window.clearInterval(l),o=null,r(new Error("Google Maps SDK timeout saat inisialisasi")))},50)}},e.onerror=()=>{o=null,e.remove(),r(new Error("Gagal memuat skrip Google Maps API"))},document.head.appendChild(e)}),o}export{w as M,h as T,f as W,y as l};
