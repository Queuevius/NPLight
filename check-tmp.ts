import { startRig } from "./tools/rig.ts";
import { openDatabase } from "./src/core/db/offers.ts";
import { setLevel } from "./src/core/permissions/offers.ts";
const rig = await startRig();
const base = rig.a.url;
const db = openDatabase(rig.a.databaseUrl);
const jar = new Map<string,string>();
function cookie(){return [...jar].map(([k,v])=>`${k}=${v}`).join("; ");}
function keep(r:Response){for(const l of r.headers.getSetCookie()){const [p]=l.split(";");const a=(p??"").indexOf("=");if(a>0)jar.set((p??"").slice(0,a),(p??"").slice(a+1));}}
let r = await fetch(base+"/accounts/sign-up",{method:"POST",redirect:"manual",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({name:"ada",email:"ada@example.org",password:"Aa1!ada"}).toString()});
keep(r);
const id=(await db.sql<{person_id:string}[]>`select person_id from accounts_people where name='ada'`)[0]?.person_id??"";
await setLevel(db,id,"admin");
// known POST route: /admin/posts/new
r = await fetch(base+"/admin/posts/new",{method:"POST",redirect:"manual",headers:{"content-type":"application/x-www-form-urlencoded",cookie:cookie()},body:"title=Hi&body=Hi&post_type=subject&user="+id});
console.log("posts/new POST status",r.status,"loc",r.headers.get("location"));
// our route
r = await fetch(base+"/admin/users/new",{method:"POST",redirect:"manual",headers:{"content-type":"application/x-www-form-urlencoded",cookie:cookie()},body:"name=cara&email=cara%40example.org&password=Aa1%21aaaa&password_confirmation=Aa1%21bbbb"});
console.log("users/new POST status",r.status,"loc",r.headers.get("location"));
await db.close(); await rig.stop();
