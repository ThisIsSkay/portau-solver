// A light lock screen: one shared password, typed once per browser and then remembered. It keeps the page out of plain
// sight; it is not security (the code is public and runs in the visitor's browser). Copies opened from a file or
// localhost are not locked. To change the password, replace HASH; everyone is then asked once more. New value, in any
// browser's console on an https page (letter case and spaces around the password don't matter, so give it in lower case):
//   crypto.subtle.digest('SHA-256',new TextEncoder().encode('portau:'+'new password')).then(b=>console.log([...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')))
(()=>{const HASH='838e9798f6182d3fa15389990be37fffcc4301abb1dc4a83b9e0323ed9c05ef5',KEY='portau_gate',root=document.documentElement;
if(location.protocol==='file:'||['localhost','127.0.0.1'].includes(location.hostname)||!(window.crypto&&crypto.subtle))return;
try{if(localStorage.getItem(KEY)===HASH)return}catch(e){}
root.classList.add('locked');                       // set before the page is drawn, so it never flashes up
const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('portau:'+s.trim().toLowerCase())))].map(x=>x.toString(16).padStart(2,'0')).join('');
document.addEventListener('DOMContentLoaded',()=>{const g=document.createElement('main');g.id='gate';g.className='felt';
  g.innerHTML='<form><h1>Password</h1><label for="gatePw">You only need to enter this once in this browser.</label>'+
    '<div class="gaterow"><input id="gatePw" type="password" autocomplete="current-password" autocapitalize="none" required><button>Open</button></div><p id="gateMsg" role="alert"></p></form>';
  document.body.prepend(g);const pw=g.querySelector('input'),msg=g.querySelector('#gateMsg');pw.focus();
  pw.addEventListener('input',()=>{msg.textContent=''});
  g.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();
    if(await hash(pw.value)!==HASH){msg.textContent='That password is not right. Try again.';pw.select();return}
    try{localStorage.setItem(KEY,HASH)}catch(err){}   // storage blocked: opens for this visit only
    g.remove();root.classList.remove('locked');window.dispatchEvent(new Event('resize'))})})})();
