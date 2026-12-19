// Map known upstream codes to actionable messages without returning raw database details.
export function supabaseError(status,body={},path=''){
 const code=body.error_code||body.code||'';let message='Supabase could not complete the request. Please try again.';let http=502;
 if(code==='invalid_credentials'||code==='invalid_grant'){http=401;message='Incorrect email or password. Use the same account you registered with.'}
 else if(code==='email_not_confirmed'){http=403;message='Please verify your email before logging in. Open the confirmation email from Supabase, then return here.'}
 else if(code==='user_banned'){http=403;message='This account is disabled. Contact your administrator.'}
 else if(code==='signup_disabled'||code==='email_provider_disabled'){http=403;message='Email registration or login is disabled for this project. Ask the administrator to enable it in Supabase Authentication.'}
 else if(code==='weak_password'){http=400;message='Choose a stronger password that meets the project password policy.'}
 else if(code==='email_address_invalid'){http=400;message='Enter a valid email address.'}
 else if(code==='over_email_send_rate_limit'){http=429;message='Supabase has reached its verification-email sending limit. Check your inbox and spam folder for an existing confirmation email. Wait for the limit to reset; for regular registrations, the project administrator should configure custom SMTP.'}
 else if(code==='email_address_not_authorized'){http=403;message='The default Supabase email service cannot send to this address. Ask the project administrator to configure custom SMTP for customer registration.'}
 else if(status===429||code==='over_request_rate_limit'){http=429;message='Supabase is temporarily limiting authentication requests. Wait before retrying; submitting repeatedly will not fix it.'}
 else if(code==='bad_jwt'||code==='session_not_found'||code==='refresh_token_not_found'){http=401;message='Your session has expired. Please log in again.'}
 else if(code==='PGRST205'||code==='42P01'||code==='PGRST202'){http=503;message=path.includes('agri_apply_action')?'Database saving is not installed yet. Run 004_live_operations.sql in Supabase SQL Editor; existing data will be preserved.':'The Supabase database setup is incomplete. Run schema.sql, or the required incremental migration if the schema is already installed.'}
 else if(code==='42501'){http=403;message='Your account cannot access this record. Ask the administrator to check your profile and database policies.'}
 else if(code==='23P01'){http=409;message='This machine or operator already has an overlapping reservation, including travel time. Choose another resource or time.'}
 else if(code==='23505'){http=409;message='This record or checkout already exists. Refresh the records before retrying.'}
 else if(code==='23503'||code==='23514'||code==='22P02'||code==='22007'){http=400;message='Check the selected records, dates and numeric values.'}
 else if(code==='P0001'){http=400;const allowed=['Authentication required','This operation requires staff access','Administrator access required','Your account must be linked to a farmer record by staff before booking','Farmer not found','Choose valid equipment','No configured tariff for this machine','Operator shift does not cover work and travel','Assign an active operator','Machine unavailable or incompatible','Invalid schedule','Booking cannot be confirmed','Booking not found','Confirmed booking required','Machine is unavailable','Job unavailable or already approved','Positive actual work measurements required','Issued invoice required','Invalid payment or overpayment','Choose a village already configured in Settings','Tool is unavailable','Tool tariff missing','Tool already returned or unavailable','Invalid return date','Nonnegative fees required','Deductions require manager review','Invalid booking transition'];message=allowed.includes(body.message)?body.message:'The operation could not be completed. Check the record status and try again.'}
 else if(code==='unexpected_failure'&&path.includes('/signup')){http=503;message='Account creation could not finish. Ask the administrator to check the registration trigger and Supabase Auth logs.'}
 else if(status===401||status===403){http=503;message='Supabase rejected the project key or session. Check the project URL/key and sign in again.'}
 else if(path.includes('/token')&&status===400){http=401;message='Login was not accepted. Check your email, password and email verification.'}
 return Object.assign(new Error(message),{status:http,code:code||'supabase_error'});
}
