/*
The Flap template supplies schemas/manifest.schema.json and
config/mini-app-capability-profiles.json in the generated ZIP.

MIT License

Copyright (c) 2026 Flap

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
"use client";
import { useRef, useState, type CSSProperties } from "react";
import { formatUnits, keccak256, stringToHex, type Hex } from "viem";
import { useFlapSdk, erc20Abi, ZERO_ADDRESS, type Address, type ContractWriteRequest, type FlapChainSdk, type ResolvedContractHandle } from "@/src/sdk";
import { TxButton, type TxButtonState } from "@/src/ui";
import { VaultABI } from "./VaultABI";

const factory = "0x9b2eef1071d99e05cef361c4681cded11827ad6b";
const registry = "0x207b3ae2ec3f278bdec42fb8927b14671f412d48";
const card = "0x19ef14f57998c93a89400a98858b2a7c9ace4ab6";
const dollar = "0x190c989d5665a0e404b444b53cae9abcfb600157";
const portal = "0x000042108465206185a077edc3f3fd2b49060000";
const samples=["HC1|97|view|0xebf277bd21d3c57850b15283d610a8ae5310632d|0xee70adab02ea7a8d8dbc889c1cae6ba828f8d719|0x386505b22f646db6bdeac814e5cea164e184f7f7a536c1e4694b22d6ded55fbb","HC1|97|view|0xd6136714ee770bfd204075b3a5b4ef3115a5851e|0x4a448194576ec4c0dde7f3d7446a07bf8f54ce25|0x2ffb2ef5eeaed267e093f3cdb52a543a921a86a21a16c1bdfa778c7cd8ec7611","HC1|97|view|0x3fe62ba45956864d41ea0e841e886cb88ca9cae5|0x7e674858a5adc45f07ff2d2eae41641615e1693c|0x41dbbaa05f241042fc5111109b1682f0328646e40e8cb17cb9ff3ffc297c475a"] as const;
const deposit=10000000000000n;
const unit=10n**18n;
const zero=ZERO_ADDRESS;

type Action="mint"|"join"|"admit"|"open"|"back"|"backAsCreator"|"claim"|"refund";
type Source={kind:"card"}|JoinCode|LaunchCode;
type JoinCode={kind:"join"|"admit";owner:Address;id:bigint;value:string;match:string};
type Binding={launch:Address;creator:Address;salt:Hex};
type LaunchCode=Binding&({kind:"view"}|{kind:"seat";owner:Address;quote:Address;price:bigint;root:bigint;mark:bigint;points:bigint[];match:string});
type CardState={id:bigint;enrolled:bigint;sealed:Hex;after:bigint;members:bigint;delay:bigint};
type Sale={launch:Address;creator:Address;salt:Hex;price:bigint;quote:Address;paid:bigint;need:bigint;listed:bigint;
  frozen:bigint;joinUntil:bigint;payUntil:bigint;duration:bigint;first:boolean;issued:boolean;token:Address;
  mine:bigint;balance?:bigint;allowance?:bigint};
type Review={source:Source;block:bigint;owner?:Address;identity?:CardState;sale?:Sale;action?:Action;notice:string};
type Intent={report:Review;call?:ContractWriteRequest};
type Result={hash:Hex;stage:"pending"|"success"|"reverted";block?:bigint};
class Problem extends Error{}
const stop=(msg:string):never=>{throw new Problem(msg)};
function ensure(value:unknown,reason="unavailable"):asserts value{if(!value)stop(reason)}
const issue=(e:unknown)=>e instanceof Problem?e.message:"unavailable";
const validHash=(x:unknown):x is Hex=>typeof x==="string"&&/^0x[0-9a-f]{64}$/i.test(x)&&!/^0x0{64}$/i.test(x);
function account(x:unknown,reason="invalidCode"):Address{
  ensure(typeof x==="string"&&/^0x[a-f0-9]{40}$/i.test(x)&&x.toLowerCase()!==zero,reason);
  return x.toLowerCase() as Address;
}
function positive(x:string){
  ensure(/^[1-9][0-9]{0,77}$/.test(x),"invalidCode");
  const value=BigInt(x);ensure(value<2n**256n,"invalidCode");return value;
}
const tag=(code:string)=>keccak256(stringToHex(code)).slice(2,10).toUpperCase();
function parse(code:string):Source {
  const clean=code.trim();
  ensure(clean.length<=1300&&/^[a-zA-Z0-9|]+$/.test(clean),"invalidCode");
  const a=clean.split("|");
  ensure(a[0]==="HC1"&&a[1]==="97","invalidCode");
  const kind=a[2];
  if(kind==="join"||kind==="admit"){
    ensure(a.length===6,"invalidCode");
    if(kind==="join")ensure(validHash(a[5]),"invalidCode");
    else positive(a[5]);
    return {kind,owner:account(a[3]),id:positive(a[4]),value:a[5],match:tag(clean)};
  }
  ensure((kind==="view"&&a.length===6)||(kind==="seat"&&a.length===19),"invalidCode");
  const launch=account(a[3]),creator=account(a[4]),salt=a[5];
  ensure(validHash(salt),"invalidCode");
  if(kind==="view")return {kind,launch,creator,salt};
  const quote=account(a[7]);ensure(quote===dollar,"otherCurrency");
  return {kind:"seat",launch,creator,salt,owner:account(a[6]),quote,price:positive(a[8]),root:positive(a[9]),
    mark:positive(a[10]),points:a.slice(11).map(positive),match:tag(clean)};
}
function connected(sdk:FlapChainSdk){
  const w=sdk.wallet;
  return w.isConnected&&w.address?account(w.address,"wrongWallet"):undefined;
}
function expectedOwner(sdk:FlapChainSdk,owner?:Address){
  ensure(owner&&sdk.context.chainId===97&&sdk.wallet.chainId===97&&!sdk.wallet.isWrongNetwork&&connected(sdk)===owner,"wrongWallet");
  return owner;
}
function noCard(e:unknown){
  if(typeof e!=="object"||!e)return false;
  const fault=e as {name?:string;cause?:{name?:string;cause?:{name?:string}}};
  return [fault.name,fault.cause?.name,fault.cause?.cause?.name].includes("ContractFunctionRevertedError");
}
async function cardInfo(sdk:FlapChainSdk,who:Address):Promise<CardState>{
  const list=<T,>(functionName:string,args:unknown[]=[])=>sdk.readContract<T>({address:registry,abi:VaultABI,functionName,args});
  const [issuer,locked,delay,members]=await Promise.all([
    list<Address>("babt"),list<bigint>("deposit"),list<bigint>("admitDelay"),list<bigint>("people")
  ]);
  ensure(account(issuer,"wrongList")===card&&locked===deposit&&delay===15n&&typeof members==="bigint","wrongList");
  let id:bigint;
  try{id=await sdk.readContract<bigint>({address:card,abi:VaultABI,functionName:"tokenIdOf",args:[who]})}
  catch(e){if(!noCard(e))throw e;id=0n}
  ensure(typeof id==="bigint"&&id>=0n);
  if(!id)return {id,enrolled:0n,sealed:"0x",after:0n,members,delay};
  const [enrolled,[sealed,after]]=await Promise.all([
    list<bigint>("commitmentOf",[id]),list<readonly [Hex,bigint]>("requestOf",[id])
  ]);
  ensure(typeof enrolled==="bigint"&&typeof after==="bigint"&&typeof sealed==="string");
  return {id,enrolled,sealed,after,members,delay};
}
function grant(report:Review,action:Action,call:ContractWriteRequest):Intent {
  ensure(report.owner,"wrongWallet");
  return {report:{...report,action},call:{...call,account:report.owner}};
}
async function register(sdk:FlapChainSdk,source:{kind:"card"}|JoinCode,owner:Address,block:bigint):Promise<Intent>{
  const identity=await cardInfo(sdk,owner);
  const {id,enrolled,sealed,after}=identity;
  const report:Review={source,identity,block,owner,notice:"cardReady"};
  if(source.kind==="card"){
    if(!id)return grant({...report,notice:"mintNote"},"mint",{address:card,abi:VaultABI,functionName:"mint",args:[owner]});
    return {report:{...report,notice:enrolled?"enrolled":after?"pendingJoin":"cardReady"}};
  }
  ensure(id===source.id&&owner===source.owner,"wrongCard");
  if(enrolled)return {report:{...report,notice:"enrolled"}};
  if(source.kind==="join"){
    ensure(!after,"pendingJoin");
    return grant({...report,notice:"joinNote"},"join",
      {address:registry,abi:VaultABI,functionName:"join",args:[source.value],value:deposit});
  }
  const commitment=positive(source.value);
  const seal=await sdk.readContract<Hex>({address:registry,abi:VaultABI,functionName:"sealOf",args:[commitment,id]});
  ensure(after>0n&&validHash(seal)&&seal.toLowerCase()===sealed.toLowerCase(),"wrongCard");
  if(BigInt(Math.floor(Date.now()/1000))<after)return {report:{...report,notice:"notReady"}};
  return grant({...report,notice:"admitNote"},"admit",
    {address:registry,abi:VaultABI,functionName:"admit",args:[id,commitment]});
}
async function offering(sdk:FlapChainSdk,contract:ResolvedContractHandle,source:LaunchCode,owner?:Address):Promise<Sale>{
  const read=<T,>(functionName:string,args:unknown[]=[])=>sdk.readContract<T>({contract,abi:VaultABI,functionName,args});
  const [hub,list,who,salt,paidWith]=await Promise.all([
    read<Address>("hub"),read<Address>("registry"),read<Address>("creator"),read<Hex>("launchSalt"),read<Address>("quoteToken")
  ]);
  ensure(account(hub,"wrongLaunch")===portal&&account(list,"wrongLaunch")===registry&&
    account(who,"wrongLaunch")===source.creator&&salt.toLowerCase()===source.salt.toLowerCase(),"wrongLaunch");
  const quote=account(paidWith,"otherCurrency");ensure(quote===dollar,"otherCurrency");
  const [price,need,paid,listed,frozen]=await Promise.all([
    read<bigint>("ticket"),read<bigint>("peopleNeeded"),read<bigint>("backers"),read<bigint>("peopleOnList"),read<bigint>("root")
  ]);
  const [joinUntil,payUntil,duration,first,issued,token,mine]=await Promise.all([
    read<bigint>("joinDeadline"),read<bigint>("backDeadline"),read<bigint>("backSeconds"),
    read<boolean>("creatorSeated"),read<boolean>("launched"),read<Address>("token"),owner?read<bigint>("tickets",[owner]):0n
  ]);
  ensure([price,need,paid,listed,frozen,joinUntil,payUntil,duration,mine].every(x=>typeof x==="bigint"&&x>=0n)
      &&typeof first==="boolean"&&typeof issued==="boolean"&&typeof token==="string");
  ensure(need>=3n&&need<=128n&&price>0n&&paid<=need&&duration>0n&&duration<=2592000n&&
    (issued?paid===need&&account(token,"wrongLaunch")!==zero:token.toLowerCase()===zero)&&
    (frozen?listed>=need*2n&&payUntil>0n:!paid&&!payUntil&&!listed)&&
    (paid===0n||first)&&mine<=paid,"wrongLaunch");
  return {launch:source.launch,creator:source.creator,salt,price,quote,paid,need,listed,frozen,
    joinUntil,payUntil,duration,first,issued,token,mine};
}
async function inspect(sdk:FlapChainSdk,source:Source):Promise<Intent>{
  ensure(sdk.context.chainId===97,"wrongNetwork");
  const owner=connected(sdk);
  if(owner)expectedOwner(sdk,owner);
  if("owner" in source)ensure(source.owner===owner,"wrongWallet");
  const block=await sdk.getBlockNumber();
  if(source.kind==="card"||source.kind==="join"||source.kind==="admit"){
    ensure(owner,"wrongWallet");return register(sdk,source,owner,block);
  }
  ensure("launch"in source,"invalidCode");
  const contract=await sdk.resolveContract("seat-by-salt",[source.creator,source.salt]);
  ensure(contract.chainId===97&&account(contract.address,"wrongLaunch")===source.launch,"wrongLaunch");
  const sale=await offering(sdk,contract,source,owner);
  const now=BigInt(Math.floor(Date.now()/1000));
  const report:Review={source,sale,block,owner,notice:"viewOnly"};
  if(source.kind==="seat")ensure(source.root===sale.frozen&&source.price===sale.price&&source.quote===sale.quote,"termsChanged");
  if(sale.issued||sale.payUntil&&now>=sale.payUntil){
    if(source.kind==="seat")return {report:{...report,notice:"closed"}};
    const kind=sale.issued?"claim":"refund";
    if(!owner||!sale.mine)return {report:{...report,notice:owner?"noDue":sale.issued?"filled":"closed"}};
    return grant({...report,notice:sale.issued?"claimNote":"refundNote"},kind,
      {contract,abi:VaultABI,functionName:kind,args:[owner]});
  }
  if(!sale.frozen){
    if(source.kind!=="view"||owner!==sale.creator||now<sale.joinUntil)return {report:{...report,notice:"awaitFreeze"}};
    const identity=await cardInfo(sdk,owner);
    if(!identity.enrolled||identity.members<2n*sale.need)return {report:{...report,identity,notice:"needCards"}};
    return grant({...report,identity,notice:"freezeNote"},"open",{contract,abi:VaultABI,functionName:"open",args:[]});
  }
  if(sale.mine||sale.paid>=sale.need)return {report:{...report,notice:"held"}};
  if(source.kind==="view"||!owner)return {report:{...report,notice:sale.first?"makeSeat":"needCreator"}};
  const creator=owner===sale.creator;
  ensure(creator?!sale.first&&sale.paid===0n:sale.first,"needCreator");
  ensure(sale.price<=2000n*unit&&sale.price*sale.need<=10000n*unit,"overCap");
  const [enabled,usd]=await sdk.readContract<readonly [boolean,bigint]>({address:portal,abi:VaultABI,functionName:"launchQuoteConfig",args:[0,dollar]});
  ensure(enabled===true&&typeof usd==="bigint"&&usd>0n,"otherCurrency");
  const [decimals,balance,allowance]=await Promise.all([
    sdk.readContract<number>({address:dollar,abi:erc20Abi,functionName:"decimals"}),
    sdk.readContract<bigint>({address:dollar,abi:erc20Abi,functionName:"balanceOf",args:[owner]}),
    sdk.readContract<bigint>({address:dollar,abi:erc20Abi,functionName:"allowance",args:[owner,sale.launch]})
  ]);
  ensure(decimals===18&&typeof balance==="bigint"&&typeof allowance==="bigint","otherCurrency");
  const priced={...report,sale:{...sale,balance,allowance}};
  if(balance<sale.price)return {report:{...priced,notice:"needBalance"}};
  if(allowance!==sale.price)return {report:{...priced,notice:"needApproval"}};
  if(creator)return grant({...priced,notice:"payCreator"},"backAsCreator",
    {contract,abi:VaultABI,functionName:"backAsCreator",args:[source.mark,source.points]});
  return grant({...priced,notice:"payBuyer"},"back",
    {contract,abi:VaultABI,functionName:"back",args:[owner,source.mark,source.points]});
}
function comparable(r:Review){
  return JSON.stringify([r.action,r.source,r.sale,r.identity,r.owner],(_,v)=>typeof v==="bigint"?v.toString():v);
}

type Translate=(key:string)=>string;
const dim="#b5cec3",leaf="#cfef91",white="#f5fff7",border="#406256";
const row:CSSProperties={display:"flex",gap:9,alignItems:"center",justifyContent:"space-between",flexWrap:"wrap"};
const panel:CSSProperties={background:"#14352b",padding:"clamp(12px,3vw,20px)",borderRadius:16,border:"1px solid "+border,marginBottom:14};
const soft:CSSProperties={display:"block",fontSize:14,color:dim,lineHeight:1.55,margin:"7px 0"};
const mono:CSSProperties={display:"block",fontFamily:"ui-monospace,monospace",fontSize:13,lineHeight:1.45,overflowWrap:"anywhere",color:white,userSelect:"all"};
const click:CSSProperties={boxSizing:"border-box",minHeight:46,padding:"11px 15px",lineHeight:1.3,background:"#204939",borderRadius:10,
  border:"1px solid "+border,color:white,fontWeight:700,fontSize:15,textAlign:"left",cursor:"pointer",fontFamily:"inherit",whiteSpace:"normal"};
const strong:CSSProperties={...click,textAlign:"center",background:leaf,borderColor:leaf,color:"#102419",width:"100%"};
const entry:CSSProperties={boxSizing:"border-box",display:"block",width:"100%",fontFamily:"ui-monospace,monospace",background:"#0b211b",color:white,
  border:"1px solid #6c9782",borderRadius:10,padding:12,fontSize:16,lineHeight:1.4,margin:"7px 0 11px"};
const title:CSSProperties={fontWeight:820,fontSize:20,lineHeight:1.24,color:white,margin:"0 0 10px"};
const tiles:CSSProperties={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(150px,100%),1fr))",gap:9};
const dateTime=(n:bigint)=>n>0n&&n<253402300800n?new Date(Number(n)*1000).toISOString().slice(0,19).replace("T"," ")+" UTC":"—";
const units=(n:bigint)=>formatUnits(n,18);
function Line({label,value}:{label:string;value:string}){
  return <div style={{margin:"10px 0"}}><div style={{...soft,margin:0,fontSize:13}}>{label}</div><code style={mono}>{value}</code></div>;
}
function Metric({label,value}:{label:string;value:string}){
  return <div style={{minWidth:0,padding:"10px 12px",background:"#0c241e",borderRadius:10}}>
    <div style={{fontWeight:650,fontSize:13,color:dim}}>{label}</div><div style={{fontWeight:760,fontSize:18,marginTop:4,color:white}}>{value}</div>
  </div>;
}
function ActionReview({r,t}:{r:Review;t:Translate}){
  const c=r.identity,s=r.sale;
  const price=(v:bigint)=>units(v)+" "+t("usd");
  const isPay=r.action==="back"||r.action==="backAsCreator";
  return <div style={panel}>
    <div style={row}><h2 style={title}>{t("review")}</h2><span style={{color:leaf,fontSize:13}}>{t("block")} {String(r.block)}</span></div>
    <p style={{fontSize:15,lineHeight:1.45,fontWeight:600,margin:"6px 0 12px"}}>{t(r.notice)}</p>
    {s&&<>
      <div style={tiles}>
        <Metric label={t("filledSeats")} value={s.paid.toString()+" / "+s.need.toString()}/>
        <Metric label={t("price")} value={price(s.price)}/>
        {r.owner&&<Metric label={t("mine")} value={String(s.mine)}/>}
        {s.allowance!==undefined&&<Metric label={t("allowance")} value={price(s.allowance)}/>}
        {s.balance!==undefined&&<Metric label={t("balance")} value={price(s.balance)}/>}
        {r.action==="refund"&&<Metric label={t("receive")} value={price(s.mine*s.price)}/>}
        {r.action==="claim"&&<Metric label={t("tokenEstimate")} value={units(500000n*unit*s.mine/s.need)}/>}
      </div>
      <p style={soft}>{t("target")} · {price(s.need*s.price)}<br/>{t("onList")} · {s.frozen?String(s.listed):t("openList")}</p>
      <Line label={t("launcher")} value={s.launch}/>
      <Line label={t("creator")} value={s.creator}/>
      <Line label={t("payToken")} value={s.quote}/>
      {s.issued?<Line label={t("issuedToken")} value={s.token}/>:
        <Line label={t(s.frozen?"endAt":"earliest")} value={dateTime(s.frozen?s.payUntil:s.joinUntil)}/>}
      {isPay&&<p style={soft}>{t("conditions")}</p>}
      {r.action==="open"&&<p style={soft}>{t("duration")} · {s.duration.toString()} {t("seconds")}</p>}
    </>}
    {c&&<>
      <div style={tiles}>
        <Metric label={t("testCard")} value={c.id?String(c.id):"—"}/>
        <Metric label={t("members")} value={String(c.members)}/>
      </div>
      <p style={soft}>{t("deposit")} · {units(deposit)} tBNB<br/>{t("delay")} · {String(c.delay)} {t("seconds")}</p>
      {c.after>0n&&<Line label={t("admitAt")} value={dateTime(c.after)}/>}
      <Line label={t("testCardContract")} value={card}/>
      <Line label={t("listContract")} value={registry}/>
    </>}
    {r.owner&&<Line label={t(isPay||r.action==="claim"||r.action==="refund"?"recipient":"account")} value={r.owner}/>}
    {r.action&&<div style={{...panel,background:"#0a241d",margin:"15px 0 0"}}>
      <div style={row}><strong>{t("send")}</strong><strong style={{color:leaf}}>
        {isPay&&s?price(s.price):r.action==="join"?units(deposit)+" tBNB":t("gasOnly")}</strong></div>
      <p style={soft}>{t("gas")}</p>
      <Line label={t("destination")} value={s?s.launch:r.action==="mint"?card:registry}/>
    </div>}
  </div>;
}
function Examples({choose,t}:{choose:(i:number)=>void;t:Translate}){
  const [picked,setPicked]=useState(0);
  const a=samples[picked].split("|")[3];
  return <section style={panel}>
    <p style={{fontSize:12,textTransform:"uppercase",fontWeight:800,letterSpacing:".08em",color:leaf,margin:"0 0 11px"}}>{t("archive")}</p>
    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
      {["five","three","refunds"].map((key,i)=><button type="button" key={key} aria-pressed={i===picked}
        onClick={()=>setPicked(i)} style={{...click,padding:"8px 12px",background:i===picked?leaf:"#204939",color:i===picked?"#102419":white}}>{t(key)}</button>)}
    </div>
    <p style={{margin:"13px 0 9px",fontSize:16,fontWeight:650}}>{t(picked===0?"fiveStory":picked===1?"threeStory":"refundStory")}</p>
    <p style={soft}>{t("actors")}</p><Line label={t("launcher")} value={a}/>
    <button type="button" style={click} onClick={()=>choose(picked)}>{t("readCase")}</button>
  </section>;
}
export default function Component(){
  const sdk=useFlapSdk({chainId:97});
  const t: Translate=(key)=>sdk.i18n.t(key);
  const wallet=sdk.wallet;
  const owner=wallet.isConnected&&wallet.address?wallet.address.toLowerCase():undefined;
  const wrong=!!owner&&(wallet.chainId!==97||wallet.isWrongNetwork||sdk.context.chainId!==97);
  const current=useRef<string|undefined>(undefined);
  current.current=wrong?undefined:owner;
  const [code,setCode]=useState("");
  const [match,setMatch]=useState("");
  const [consent,setConsent]=useState(false);
  const [report,setReport]=useState<Review|null>(null);
  const [result,setResult]=useState<Result|null>(null);
  const [error,setError]=useState("");
  const [unclear,setUnclear]=useState(false);
  const [stage,setStage]=useState<TxButtonState>("idle");
  const lock=useRef(false);
  const busy=["validating","simulating","writing","confirming"].includes(stage);
  const frozen=!!result&&result.stage==="pending"||unclear;
  const stale=!!report&&(report.owner!==owner||wrong);
  const paired=report&&"match" in report.source?report.source.match:null;
  const ready=!!report&&!!report.action&&!!owner&&!stale&&!busy&&!result&&!unclear&&consent&&(!paired||match===paired);
  function reset(){
    if(lock.current||frozen)return;
    setError("");setResult(null);setReport(null);setConsent(false);setStage("idle");setMatch("");setCode("");
  }
  async function check(kind:"card"|"code"|"sample",sample=0){
    if(lock.current||frozen)return;
    lock.current=true;setStage("validating");setError("");setConsent(false);setReport(null);setResult(null);setMatch("");
    try{
      const requested: Source=kind==="card"?{kind:"card"}:parse(kind==="sample"?samples[sample]:code);
      if(kind!=="code")setCode("");
      const next=await inspect(sdk,requested);
      ensure(current.current===next.report.owner,"wrongWallet");
      setReport(next.report);setCode("");setStage("idle");
    }catch(e){setError(issue(e));setStage("failed")}
    finally{lock.current=false}
  }
  async function waitFor(hash:Hex){
    setStage("confirming");setResult({hash,stage:"pending"});
    try{
      const receipt=await sdk.waitForTx(hash);
      ensure(validHash(receipt.hash)&&receipt.hash.toLowerCase()===hash.toLowerCase()&&
        (receipt.status==="success"||receipt.status==="reverted")&&typeof receipt.blockNumber==="bigint","later");
      setResult({hash,stage:receipt.status,block:receipt.blockNumber});
      setStage(receipt.status==="success"?"success":"failed");
    }catch{setError("later");setStage("failed")}
  }
  async function refreshReceipt(){
    if(lock.current||result?.stage!=="pending"||wrong)return;
    lock.current=true;setError("");
    try{await waitFor(result.hash)}
    finally{lock.current=false}
  }
  async function confirm(){
    if(lock.current||!report||!ready||!report.owner)return;
    lock.current=true;setStage("validating");setError("");
    let asked=false;
    try{
      const who=expectedOwner(sdk,report.owner);
      ensure(current.current===who,"wrongWallet");
      if("match"in report.source)ensure(report.source.match===match,"matchError");
      const next=await inspect(sdk,report.source);
      ensure(next.call&&comparable(next.report)===comparable(report),"changed");
      expectedOwner(sdk,who);ensure(current.current===who,"wrongWallet");
      setStage("simulating");
      const simulation=await sdk.simulateContract(next.call);
      expectedOwner(sdk,who);ensure(current.current===who,"wrongWallet");
      setStage("writing");asked=true;
      const hash=await sdk.writeContract(simulation.request);
      ensure(validHash(hash),"unknownTx");
      await waitFor(hash);
    }catch(e){
      if(asked){setUnclear(true);setError("unknownTx")}
      else{setConsent(false);setError(e instanceof Problem?e.message:"simulationStopped")}
      setStage("failed");
    }finally{lock.current=false}
  }
  const action=report?.action;
  const buttonTitle=action?t(action):t("read");
  return <main className="min-h-screen w-full" style={{background:"#0a1914",color:white,padding:"clamp(12px,3vw,24px)",
    fontFamily:"system-ui, sans-serif",lineHeight:1.46,overflowWrap:"anywhere",boxSizing:"border-box",fontVariantNumeric:"tabular-nums"}}>
    <div style={{width:"100%",maxWidth:720,margin:"0 auto"}}>
      <header style={{margin:"0 0 18px"}}>
        <div style={row}>
          <h1 style={{fontSize:26,fontWeight:840,letterSpacing:"-.04em",lineHeight:1.2,margin:0,color:white}}>{t("title")}</h1>
          <strong style={{fontSize:13,color:leaf}}>{t("network")}</strong>
        </div>
        <p style={{fontSize:15,margin:"12px 0 5px"}}>{t("privacy")}</p>
        <p style={soft}>{t("disclosure")}</p>
        {owner?<Line label={t("connected")} value={owner}/>:<p style={soft}>{t("guest")}</p>}
        {!owner&&<button type="button" style={click} onClick={()=>wallet.connect()}>{t("connect")}</button>}
        {wrong&&<div role="alert">
          <p style={soft}>{t("wrongNetwork")}</p>
          {wallet.canSwitchChain&&<button type="button" disabled={wallet.isSwitchingChain} style={click}
            onClick={()=>void wallet.switchChain().catch(()=>setError("wrongNetwork"))}>{t("wrong")}</button>}
        </div>}
      </header>
      {!report&&!wrong&&<>
        <section style={panel}>
          <h2 style={title}>{t("testCard")}</h2>
          <p style={soft}>{t("cardIntro")}</p>
          <button type="button" style={click} disabled={!owner||busy} onClick={()=>void check("card")}>{t("cardCheck")}</button>
        </section>
        <section style={panel}>
          <h2 style={title}>{t("seatCode")}</h2>
          <p style={soft}>{t("codeNote")}</p>
          <label style={{fontSize:14,fontWeight:650}}>{t("paste")}
            <textarea autoComplete="off" autoCapitalize="off" spellCheck={false} rows={3} maxLength={1301}
              disabled={busy} style={entry} value={code} placeholder="HC1|97|…" onChange={e=>{setCode(e.currentTarget.value);setError("")}}/>
          </label>
          <button type="button" disabled={busy||!code.trim()} style={{...strong,opacity:busy||!code.trim()?0.6:1}} onClick={()=>void check("code")}>
            {busy?t("checking"):t("read")}</button>
        </section>
      </>}
      {report&&<>
        <ActionReview r={report} t={t}/>
        {stale&&!result&&<p role="alert">{t("wrongWallet")}</p>}
        {action&&!result&&!stale&&!unclear&&<section style={panel}>
          {paired&&<label style={{fontSize:14}}>{t("checkTag")}
            <input spellCheck={false} autoComplete="off" autoCapitalize="characters" value={match} disabled={busy} maxLength={8}
              onChange={e=>{setMatch(e.currentTarget.value.trim().toUpperCase());setError("")}} style={entry}/>
            {match.length===8&&match!==paired&&<span role="alert" style={soft}>{t("matchError")}</span>}
          </label>}
          <label style={{display:"flex",alignItems:"flex-start",gap:9,fontSize:14,marginBottom:13}}>
            <input type="checkbox" disabled={busy} checked={consent} style={{width:21,height:21,flexShrink:0,margin:"0 0 0 1px"}}
              onChange={e=>setConsent(e.currentTarget.checked)}/>
            <span>{t("confirmRead")}</span>
          </label>
          <TxButton state={stage} type="button" idleLabel={buttonTitle} disabled={!ready} style={{...strong,opacity:ready?1:0.65}}
            onClick={()=>void confirm()}>{busy?t(stage):buttonTitle}</TxButton>
        </section>}
        {result&&<section style={panel} role="status">
          <strong style={{color:leaf}}>{t(result.stage)}</strong>
          <Line label={t("hash")} value={result.hash}/>
          {result.block!==undefined&&<Line label={t("receiptBlock")} value={String(result.block)}/>}
          {result.stage==="pending"&&!busy&&<button type="button" disabled={wrong} style={click} onClick={()=>void refreshReceipt()}>{t("recheck")}</button>}
          {result.stage==="success"&&<p style={soft}>{t(action==="mint"?"afterMint":action==="join"?"afterJoin":action==="admit"?"afterAdmit":action==="open"?"afterOpen":action==="claim"||action==="refund"?"afterCollect":"afterPay")}</p>}
        </section>}
      </>}
      {error&&<div role="alert" style={{...panel,background:"#43381c",color:"#ffe3ab",borderColor:"#a58b48"}}>{t(error)}</div>}
      {busy&&<p role="status" style={soft}>{t(stage)}</p>}
      {(report||error)&&!frozen&&<button type="button" style={click} disabled={busy} onClick={reset}>{t("startOver")}</button>}
      {!report&&!busy&&!wrong&&<Examples choose={i=>void check("sample",i)} t={t}/>}
      <div style={{marginTop:18}}>
        <p style={soft}>{t("boundary")}</p>
        <Line label={t("verifiedFactory")} value={factory}/>
      </div>
    </div>
  </main>;
}
