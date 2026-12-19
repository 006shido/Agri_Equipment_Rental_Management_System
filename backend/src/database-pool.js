import pg from 'pg';

export function createDatabasePool(options,Pool=pg.Pool,report=console.warn){
 const pool=new Pool(options);
 // Supabase/poolers can close idle sockets. Without an error listener the
 // EventEmitter error terminates Node, taking the entire Express API offline.
 pool.on('error',error=>report('[database] Idle connection closed ('+(error.code||'connection_error')+'). The pool will reconnect.'));
 pool.on('connect',client=>client.on('error',error=>{
  client.agriConnectionFailed=true;
  report('[database] Connection interrupted ('+(error.code||'connection_error')+'). The request can be retried.');
 }));
 return pool;
}
