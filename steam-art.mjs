import {chromium} from 'playwright'
import fs from 'node:fs'
const dir='deck-check/browser-art'
fs.mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
try{
const page=await browser.newPage()
const mark=(x,y,w)=>`<g transform="translate(${x} ${y}) scale(${w/120})">
<path fill="none" stroke="white" stroke-width="6" stroke-linejoin="round" d="M8 94V28Q8 20 16 20H43L56 33H94Q101 33 101 40V48M23 48H101"/>
<path fill="white" fill-rule="evenodd" d="M6 92L18 51Q19 45 26 45H110Q118 45 116 53L104 94Q102 101 95 101H13Q4 101 6 92Z M38 59H47V68H56V77H47V86H38V77H29V68H38Z
 ${[[80,62],[80,83],[69.5,72.5],[90.5,72.5]].map(([x,y])=>`M${x-4.4} ${y}a4.4 4.4 0 1 0 8.8 0a4.4 4.4 0 1 0 -8.8 0Z`).join(' ')}"/>
</g>`
const title=(x,y,size,center=false)=>`<g font-family="Segoe UI,Arial" font-weight="600" font-size="${size}" fill="white" text-anchor="${center?'middle':'start'}"><text x="${x}" y="${y}">Big Picture</text><text x="${x}" y="${y+size*1.19}">File Browser</text></g>`
const layout=mark(61,95,240)+title(336,192,92)
for(const [key,w,h,content] of [
 ['wide',920,430,layout],['portrait',600,900,mark(118,126,364)+title(300,578,84,true)],
 ['hero',3840,1240,`<g opacity=".055" fill="none" stroke="white" stroke-width="3">${[560,680,800,920,1040,1160].map(r=>`<circle cx="2810" cy="620" r="${r}"/>`).join('')}</g><g opacity=".88">${mark(2310,120,1000)}</g>`],
 ['logo',1720,500,`<g transform="translate(-68,-173) scale(1.98)">${layout}</g>`],
 ['icon',256,256,mark(14,14,228)]]){
 await page.setViewportSize({width:w,height:h})
 await page.setContent(`<style>body{margin:0;background:${key==='logo'?'transparent':'linear-gradient(155deg,#414244,#28292b)'}}</style><svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${content}</svg>`)
 await page.screenshot({path:dir+'/'+key+'.png',omitBackground:true})
}
}finally{await browser.close()}
