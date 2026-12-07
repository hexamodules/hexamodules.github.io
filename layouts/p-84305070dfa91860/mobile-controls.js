// Interior controls are rebuilt after each selection. Resolve their live targets
// when a drawer button is pressed instead of keeping a detached source button.
const attributes=['wall-color','ceiling-color','floor-color'];
function sourceFor(button){
 const field=button.closest('.pm-content fieldset');
 if(!field)return null;
 const fields=[...field.parentElement.querySelectorAll('fieldset')];
 const attr=attributes[fields.indexOf(field)];
 if(!attr)return null;
 return [...document.querySelectorAll(`[data-${attr}]`)].find(s=>s.textContent.trim()===button.textContent.trim());
}
document.addEventListener('click',event=>{
 const button=event.target.closest?.('.pm-content fieldset button');
 if(!button)return;
 const source=sourceFor(button);if(!source)return;
 event.preventDefault();event.stopImmediatePropagation();source.click();
 setTimeout(()=>document.querySelectorAll('.pm-content fieldset button').forEach(b=>{
  const current=sourceFor(b);if(current)b.setAttribute('aria-pressed',current.getAttribute('aria-pressed')||String(current.classList.contains('active')));
 }),200);
},true);
