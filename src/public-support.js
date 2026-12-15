const form=document.querySelector('#help-form')
const receipt=document.querySelector('#receipt')
const button=form.querySelector('button')
const id=crypto.randomUUID()
form.onsubmit=async event=>{
  event.preventDefault()
  if(button.disabled)return
  button.disabled=true
  receipt.textContent='Submitting…'
  try{
    const response=await fetch('/api/public-support',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(form)),id})})
    const result=await response.json()
    if(!response.ok)throw Error(result.error||'Please try again.')
    form.hidden=true
    receipt.textContent='Ticket submitted. Your reference is '+result.id+'. Keep this reference for follow-up.'
    receipt.focus()
  }catch(error){
    receipt.textContent=error instanceof TypeError?'Connection interrupted. Please try again.':error.message
    button.disabled=false
  }
}
