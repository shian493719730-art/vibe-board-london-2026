const form=document.querySelector('form'),preview=document.querySelector('#preview'),receipt=document.querySelector('#receipt');let reviewed='';
const values=()=>JSON.stringify([...form.querySelectorAll('input,textarea')].map(n=>({field:n.getAttribute('aria-label'),value:n.value})),null,2);
form.onsubmit=e=>e.preventDefault();
document.querySelector('#preview-button').onclick=()=>{if(!form.reportValidity())return;reviewed=values();preview.textContent='Application preview\n'+reviewed;};
document.querySelector('#submit-button').onclick=()=>{if(!form.reportValidity())return;if(reviewed!==values()){preview.textContent='Preview the current application before submitting.';return;}receipt.hidden=false;receipt.textContent='SIMULATION RECEIPT · '+crypto.randomUUID()+' · '+new Date().toISOString()+' · Nothing was sent to an employer.';};
