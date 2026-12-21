export class LiveRequestError extends Error {
  constructor(public status:number,message:string){super(message)}
}

export async function request<T=void>(action:string,data:object={},keepalive=false):Promise<T>{
  const response=await fetch('/api/lives',{
    method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',keepalive,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data}),signal:AbortSignal.timeout(8500)
  })
  const value=await response.json()
  if(!response.ok)throw new LiveRequestError(response.status,value.error)
  return value
}
export const describe=(e:unknown)=>e instanceof LiveRequestError?e.message:'Connexion interrompue. Réessayez.'
