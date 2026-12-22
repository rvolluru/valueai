const getToken = async()=> window.localStorage.getItem('regression_identity') || null;
const signOut = async()=>{window.localStorage.removeItem('regression_identity');window.location.assign('/')};
export const ClerkProvider=({children})=>children;
export const useAuth=()=>({isLoaded:true,isSignedIn:Boolean(window.localStorage.getItem('regression_identity')),getToken});
export const useClerk=()=>({signOut});
const users={};
export function useUser(){
 const id=window.localStorage.getItem('regression_identity');
 if(!id)return {user:null};
 users[id] ||= {id,firstName:'Regression',lastName:'Member',username:id.replaceAll('-','_'),publicMetadata:id==='qa-admin'?{role:'admin'}:{},primaryEmailAddress:{emailAddress:`${id}@example.invalid`,verification:{status:'verified'}}};
 return {user:users[id]};
}
export const useSignIn=()=>({isLoaded:true,signIn:{}});
export const useSignUp=()=>({isLoaded:true,signUp:{}});
export const SignInButton=({children})=>children;
