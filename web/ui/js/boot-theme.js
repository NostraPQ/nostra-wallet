// Runs before the page paints: puts the saved light/dark choice on <html>, so the first frame has the right colours.
// With no saved choice it is light (17 Dec: white by default; v3 key, so older saved 'system' choices start light again).
try{var t=localStorage.getItem('nostra-theme-v3')||'light';if(t==='system')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t;if(t==='dark')document.documentElement.setAttribute('data-night','')}catch(e){}
// The side bar folded to its thin strip, if that was the choice last time (ui/js/app.js), also from the first frame.
try{if(localStorage.getItem('nostra-wallet-rail')==='slim')document.documentElement.classList.add('slim')}catch(e){}
// The loader (ui/js/load.js) plays every time the wallet opens or is loaded again, not on going back,
// and steps aside after 8.6 s whatever happens. The wallet is one page, so moving around inside it never plays it.
(function(){try{var v=performance.getEntriesByType('navigation')[0],d=document.documentElement;if(!(v&&v.type=='back_forward')){d.classList.add('n-loading');setTimeout(function(){d.classList.remove('n-loading')},8600)}}catch(e){}})()
