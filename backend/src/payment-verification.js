const fail=(status,message)=>Object.assign(Error(message),{status});
export async function verifyPayment(pool,user,id,data){
 if(!['staff','admin'].includes(user.role))throw fail(403,'Only staff and administrators can verify payments.');
 const amount=Number(data?.amount),note=typeof data?.note==='string'?data.note.trim():'';
 if(data?.bankChecked!==true||!Number.isFinite(amount)||amount<=0||amount>999999999999.99||Math.abs(amount*100-Math.round(amount*100))>0.001||note.length>500)throw fail(400,'Confirm the bank receipt and enter the received amount with at most two decimals.');
 const c=await pool.connect();try{
  await c.query('begin');
  const row=(await c.query('select id,status from public.agri_payment_proofs where id=$1 for update',[id])).rows[0];
  if(!row)throw fail(404,'Payment proof not found.');
  if(row.status==='Verified'){await c.query('commit');return {status:'Verified',alreadyVerified:true}}
  if(row.status!=='Awaiting verification')throw fail(409,'This submission cannot be verified.');
  await c.query("update public.agri_payment_proofs set status='Verified',verified_by=$2,verified_at=now(),verified_amount=$3,verification_note=$4 where id=$1",[id,user.id,amount,note]);
  await c.query('commit');return {status:'Verified'};
 }catch(e){try{await c.query('rollback')}catch{}if(e.code==='23505')throw fail(409,'This UPI reference has already been verified on another submission.');throw e}finally{c.release(c.agriConnectionFailed===true)}
}
