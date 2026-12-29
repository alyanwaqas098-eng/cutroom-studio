'use strict'
function home(){
 const jump=(route,glyph,title,description)=>btn('go:'+route,'<span class="toolIcon">'+icon(glyph)+'</span><span><b>'+title+'</b><small>'+description+'</small></span>'+icon('arrow'),'jump')
 return '<div class="welcome"><div class="vista">'+landscape()+
 '<div class="welcomeText"><h1>Start a new edit</h1><p>Drop a video here to get started.</p><div class="row wrap">'+btn('browse',icon('upload')+'Choose video','choose')+btn('startEdit','Open library','fromLibrary')+'</div></div></div>'+
 '<div class="shortcuts">'+jump('finder','finder','Clip Finder','Pick moments from a longer video.')+jump('lab','lab','Style Lab','Build a style from references.')+'</div></div>'
}
function scoutSoon(){
 body.innerHTML='<section class="scoutSoon"><div class="soonBrand">'+icon('compass')+'</div><h1>Footage Scout</h1><span class="soon">Coming soon</span><p>Platform search is in development.<br>Open a local video in Clip Finder to get started.</p><div class="platforms">'+platforms.map(p=>'<span>'+h(p)+'</span>').join('')+'</div>'+btn('go:finder','Open Clip Finder'+icon('arrow'),'secondary')+'</section>'
}
function landscape(){
 return `<svg class="landscape" aria-hidden="true" viewBox="0 0 1000 360" preserveAspectRatio="xMaxYMid slice" xmlns="http://www.w3.org/2000/svg">
 <defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#1e3160"/><stop offset=".29" stop-color="#566fd3"/><stop offset=".57" stop-color="#e399ac"/><stop offset=".72" stop-color="#ffcc96"/><stop offset="1" stop-color="#445fc1"/></linearGradient>
 <linearGradient id="mist"><stop stop-color="#152342"/><stop offset=".24" stop-color="#162445" stop-opacity=".99"/><stop offset=".48" stop-color="#182951" stop-opacity=".76"/><stop offset=".75" stop-color="#142451" stop-opacity="0"/></linearGradient>
 <radialGradient id="glow"><stop stop-color="#ffde9f" stop-opacity=".8"/><stop offset="1" stop-color="#ff9486" stop-opacity="0"/></radialGradient>
 <linearGradient id="lake" x2="0" y2="1"><stop stop-color="#ffba9e"/><stop offset=".29" stop-color="#ad8ebd"/><stop offset="1" stop-color="#4c68c7"/></linearGradient>
 <pattern id="ruler" width="60" height="13" patternUnits="userSpaceOnUse"><path d="M0 0v11M12 0v5M24 0v5M36 0v5M48 0v5" stroke="#cedcff" stroke-width="1.3"/></pattern>
 </defs>
 <path fill="url(#sky)" d="M0 0h1000v360H0z"/>
 <circle cx="777" cy="152" r="182" fill="url(#glow)"/><circle cx="777" cy="152" r="50" fill="#fff1c8"/>
 <path fill="#ffc9bc" opacity=".48" d="M842 118l46-3 9-4 33-1 17-4 53-3v14zm-202 32 55-2 15-3 40 1 10 1 38 1-66 2zM574 92l42-3 34-1 22 3z"/>
 <path fill="#9b7ba7" d="M450 210l106-70 87 32 41-19 13 3 49 28 19-7 39 18 88-48 108-28v157H450z"/>
 <path fill="#6069b0" d="M360 190l115-82 75 53 62-45 54 52 28 10 82 39 60-26 46-37 29 1 47-43 42-22v167H360z"/>
 <path fill="#d29ab1" d="M612 116l54 52 28 10 23 14-63-19-14-11-7 1-19-27 3 17-20-20-22 14z"/>
 <path fill="#374f9f" d="m436 140 94-41 107 94 45 11 49 28 65-14 52-27 24-27 13-3 61-84 54 28v164H410z"/>
 <path fill="#7884d1" d="m946 77-7 40-12 9-16 37-7-9-34 27 16-28z"/>
 <path fill="#253d83" d="m1000 99-26 13-45 58-39 13-16 17-39 11-51 28H540v30h460z"/>
 <path fill="url(#lake)" d="M556 238h444v122H556z"/>
 <path fill="#ffe1af" opacity=".75" d="M767 239h25l-2 3-34 2 51 2-33 4 36 1-82 4 35-5-14-3 18-2-26-2zm-21 23 42-2 30 3-40 1zM708 282l97-6 36 4-82 1zm33 18 89-3-47 5z"/>
 <path fill="#192e67" d="M260 112l200-59 160 147 66 16 46 22-94 2 86 24-196 28-183-4zm740 60-49 21-47 32-88 17 184 14z"/>
 <path fill="#0e214d" d="m1000 191-85 58-57 19-46 3 98 9-93 24-189 56h372zM0 137h373l220 119 88 20-37 8 101 24-171 52H0z"/>
 <path fill="#0c1a3b" d="M1000 248L879 301l-95 59h216zM390 200l147 57 119 66 117 37H379z"/>
 <path fill="url(#mist)" d="M0 0h1000v360H0z"/>
 <g fill="#f1f5ff" opacity=".8">${[[534,75],[601,41],[803,41],[720,73],[891,66],[862,39],[679,32],[644,64],[571,31],[986,48],[734,47],[668,91],[515,46],[688,60]].map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(i%4===0?1.35:.72)+'"/>').join('')}</g>
 <g opacity=".72"><path d="M515 26h458" stroke="#baccff" stroke-width=".8"/><path d="M515 26h458v12H515z" fill="url(#ruler)"/></g>
 <path d="M777 26v307" stroke="#fff5e2" opacity=".48" stroke-width="1"/>
 <path d="M771 19h12v9l-6 6-6-6z" fill="#fff8e8"/>
 <g fill="#edf5ff" opacity=".6">${Array.from({length:114},(_,i)=>{const h=Math.round(2+Math.abs(Math.sin(i*.29)*Math.cos(i*.147)*Math.sin(i*2.2))*25);return '<rect x="'+(516+i*4)+'" y="'+(317-h/2)+'" width="2" height="'+h+'" rx="1"/>'}).join('')}</g>
 </svg>`
}
