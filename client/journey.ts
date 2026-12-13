import { icon } from './icons'

import { chapters, names } from '../shared/towerNames'

const colors=['#e57969','#f7b52f','#ff8b34','#ffa225','#ffbe26','#53dcf0','#f3d78a','#f17a36','#e8b958','#54ddf4']
const pad=(n:number)=>String(n).padStart(2,'0')

export function chapterList() {
  return `<ol class="journey-stops">${chapters.map((name,i)=>`<li style="--chapter:${colors[i]}"><b>${pad(i+1)}</b>${name}</li>`).join('')}</ol>`
}

export function returnCoin(team:boolean) {
  return `<div class="return-machine" aria-label="카트 반납 완료, 100원 반환">
    <div class="return-handle">${icon('cart',23)}</div>
    ${team?`<div class="return-links">${icon('chain',22)}${icon('chain',22)}</div>`:''}
    <div class="return-cash">100</div><div class="return-slot"></div>
  </div>`
}

export const sectionId=(index:number)=>pad(Math.floor(index/10)+1)+'-'+pad(index%10+1)

export function sectionOptions(index:number) {
  const chapter=Math.floor(index/10)
  return names.slice(chapter*10,chapter*10+10).map((name,i)=>{
    const n=chapter*10+i
    return `<option value="${n}" ${n===index?'selected':''}>${sectionId(n)} · ${name}</option>`
  }).join('')
}

export function sectionMenu(index:number,racing=false) {
  return `<div class="section-start">
    <div class="section-start-head"><b>${icon('map',15)} 연습 시작 지점</b>${racing?'':'<span>혼자 연습 전용</span>'}</div>
    <div class="section-choices">
      <select name="journey-chapter" aria-label="연습할 장">${chapters.map((c,i)=>`<option value="${i}" ${i===Math.floor(index/10)?'selected':''}>${pad(i+1)}장 · ${c}</option>`).join('')}</select>
      <select name="journey-section" aria-label="연습할 구간">${sectionOptions(index)}</select>
    </div>
    ${racing?'<button class="button secondary" type="button" data-action="restart-section">이 구간에서 새로 시작</button>':''}
  </div>`
}
