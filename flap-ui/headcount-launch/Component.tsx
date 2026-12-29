import { useRef, useState, type CSSProperties } from "react";

type Messages = Record<string, string>;
type Identity = Readonly<{ chainId: number; factoryAddress: string }>;
type Snapshot = Readonly<{
  pool?: string | null;
  registry?: string | null;
  creator?: string | null;
  creatorSeated?: boolean | null;
  joinDeadline?: string | null;
  backSeconds?: string | null;
  hub?: string | null;
  tickets?: string | null;
  peopleNeeded?: string | null;
  peopleOnList?: string | null;
  backers?: string | null;
  ticket?: string | null;
  quoteToken?: string | null;
  backDeadline?: string | null;
  launched?: boolean | null;
  token?: string | null;
}>;
type DetailProps = {
  context: Readonly<{
    identity: Identity;
    locale?: string;
    previewOnly?: boolean;
    launcherAddress: string | null;
    snapshot: Snapshot | null;
  }>;
  messages: Messages;
  host?: Readonly<{ redirect?(path: string): boolean }>;
};

const factory = "0x9b2eef1071d99e05cef361c4681cded11827ad6b";
const demo = "0xebf277bd21d3c57850b15283d610a8ae5310632d";
const dollar = "0x190c989d5665a0e404b444b53cae9abcfb600157";
const archive: Snapshot = {
  pool: "0x712e6124a6e8E13d9B8ED231eC26c48965FF975A", registry: "0x207B3ae2eC3f278Bdec42fB8927B14671f412d48", creator: "0xee70adaB02eA7a8D8DBc889C1caE6bA828f8D719", creatorSeated: true, joinDeadline: "1798227328", backSeconds: "3600", hub: "0x000042108465206185A077Edc3F3fd2b49060000",
  peopleNeeded: "5", backers: "5", ticket: "400000000000000000000", quoteToken: dollar,
  peopleOnList: "60", backDeadline: "1798230928", launched: true,
  token: "0x0b449735816cf39c766e9f50deffd2dd61327777",
};
const ink = "#152e29", sea = "#045847", faint = "#425f57", cream = "#fffdf3", line = "#d1d9cb";
const shell: CSSProperties = {
  fontFamily: "system-ui, sans-serif", fontSize: 15, lineHeight: 1.5, color: ink, background: cream,
  boxSizing: "border-box", maxWidth: 740, width: "100%", margin: "0 auto", border: "1px solid "+line,
  borderRadius: 18, overflowWrap: "anywhere", textAlign: "left", fontVariantNumeric: "tabular-nums",
};
const pad = "clamp(14px, 4vw, 26px)";
const eyebrow: CSSProperties = { fontSize: 12, fontWeight: 760, letterSpacing: ".06em", lineHeight: 1.45 };
const flex: CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between" };
const slab: CSSProperties = { background: "#eef1e6", padding: "11px 12px", borderRadius: 10, minWidth: 0 };
const mono: CSSProperties = { fontFamily: "ui-monospace, monospace", fontSize: "clamp(11.5px,3vw,13px)", lineHeight: 1.5, display: "block", userSelect: "text", color: ink, overflowWrap: "anywhere" };
const fold: CSSProperties = { ...flex, width: "100%", boxSizing: "border-box", padding: "13px 0", color: sea,
  background: "transparent", textAlign: "left", cursor: "pointer", minHeight: 48, border: "none", borderTop: "1px solid "+line,
  fontFamily: "inherit", fontSize: 15, fontWeight: 730 };
const addr = (s?:string|null) => typeof s === "string" && /^0x(?!0{40}$)[a-f0-9]{40}$/i.test(s) ? s.toLowerCase() : null;
const supported = (id?:Identity) => id?.chainId === 97 && addr(id.factoryAddress) === factory;
function uint(x?:string|null) {
  return typeof x === "string" && /^(0|[1-9][0-9]{0,77})$/.test(x) && BigInt(x) < 2n ** 256n ? BigInt(x) : null;
}
function units(amount:bigint) {
  const d=amount.toString().padStart(19,"0");
  const fraction=d.slice(-18).replace(/0+$/,"");
  return d.slice(0,-18)+(fraction ? "."+fraction : "");
}
function dateUTC(n:bigint|null,locale:string) {
  if (n===null || n<=0n || n>=253402300800n) return null;
  return Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale === "ko" ? "ko-KR" : "en-GB",{
    dateStyle:"medium",timeStyle:"short",timeZone:"UTC",hourCycle:"h23",
  }).format(Number(n)*1000)+" UTC";
}
function Value({ label, value }: {label:string;value:string}) {
  return <div style={slab}>
    <div style={{fontWeight:600,fontSize:13,color:faint}}>{label}</div>
    <div style={{fontWeight:810,lineHeight:1.28,fontSize:19,letterSpacing:"-.02em",marginTop:4}}>{value}</div>
  </div>;
}
function Address({ label, value }: {label:string; value:string|null}) {
  if (!value) return null;
  return <div style={{marginBottom:12}}><dt style={{...eyebrow,color:faint}}>{label}</dt>
    <dd style={{...mono,margin:"3px 0 0"}}><HexValue value={value}/></dd></div>;
}
function Intro({text}: {text:string}) {
  return <section style={{...shell,padding:pad}}><strong>Headcount</strong>
    <p role="status">{text}</p><code style={mono}>{factory}</code></section>;
}
function Step({ n, label, detail }: {n:string;label:string;detail:string}) {
  return <li style={{display:"grid",gridTemplateColumns:"28px 1fr",gap:6,marginBottom:14}}>
    <span style={{color:sea,fontWeight:800}}>{n}</span>
    <div><strong>{label}</strong><p style={{margin:"3px 0",fontSize:14,color:faint}}>{detail}</p></div>
  </li>;
}
function Counters({ seats,total }: {seats:bigint;total:bigint}) {
  if(total>18n) return <div aria-hidden="true" style={{height:9,marginTop:16,borderRadius:6,background:"#53786d"}}>
    <div style={{width:String(Number(seats*10000n/total)/100)+"%",background:"#caf28c",height:"100%",borderRadius:6}}/>
  </div>;
  return <div aria-hidden="true" style={{display:"flex",gap:5,marginTop:16}}>
    {Array.from({length:Number(total)},(_,i)=>
      <span key={i} style={{flex:1,borderRadius:"7px 7px 3px 3px",border:"1px solid #8dac9d",height:total>10n?14:23,
        background:BigInt(i)<seats?"#caf28c":"transparent",borderBottom:"4px solid "+(BigInt(i)<seats?"#95c74d":"#8dac9d")}}/>)}
  </div>;
}

export function Launcher({context,messages}:DetailProps) {
  const [more,setMore]=useState(false);
  const [addresses,setAddresses]=useState(false);
  const m=messages;
  if(!supported(context.identity))return <Intro text={m.badIdentity}/>;
  const placeholder=context.launcherAddress===null && !context.snapshot && context.previewOnly===true;
  const launch=placeholder?demo:addr(context.launcherAddress);
  const s=placeholder?archive:context.snapshot;
  if(!s||!launch)return <Intro text={m.missing}/>;
  const paid=uint(s.backers), needed=uint(s.peopleNeeded), onList=uint(s.peopleOnList), ticket=uint(s.ticket);
  const quote=addr(s.quoteToken), issued=addr(s.token);
  const valid=paid!==null && needed!==null && needed>=3n && paid<=needed;
  const counts=valid && (s.launched!==true || paid===needed);
  const live=s.launched===true && !!issued && counts;
  const joinAt=dateUTC(uint(s.joinDeadline),context.locale||"en");
  const until=uint(s.backDeadline);
  const closed=until!==null && until>0n && until<=BigInt(Math.floor(Date.now()/1000));
  const held=uint(s.tickets);
  const atFactory=(!s.hub || addr(s.hub)===portal) && (!s.registry || addr(s.registry)===registry);
  if (!atFactory) return <Intro text={m.badIdentity}/>;
  const state=live ? m.issued : s.launched===false && !issued ? m.waiting : m.unknown;
  const cash=quote===dollar;
  const fee=(n:bigint)=>cash?units(n)+" "+m.testUsd:n.toString()+" "+m.units;
  const terms=ticket!==null && ticket>0n && counts;
  const date=dateUTC(uint(s.backDeadline),context.locale||"en");
  const sample=launch===demo && live && issued===archive.token && onList===60n && needed===5n && paid===5n && cash && ticket===400000000000000000000n;
  const partial=!counts || !terms || !quote || state===m.unknown || (live && !onList);
  return <article style={shell}>
    {placeholder && <div role="note" style={{padding:"14px "+pad,background:"#ffe68a",borderRadius:"17px 17px 0 0"}}>
      <b>{m.archived}</b><div style={{fontSize:14}}>{m.noInstance}</div>
    </div>}
    <div style={{borderRadius:placeholder?0:"17px 17px 0 0",background:"#103f35",padding:pad,color:"#fbfff6"}}>
      <div style={flex}>
        <strong style={{fontWeight:850,letterSpacing:"-.045em",fontSize:23}}>Headcount</strong>
        <span style={{...eyebrow,color:"#cae8dc"}}>{m.network}</span>
      </div>
      <div style={{...flex,marginTop:23}}>
        <div style={eyebrow}>{m.seats}</div>
        <span style={{padding:"4px 11px",borderRadius:20,fontSize:14,fontWeight:760,color:ink,background:live?"#caf28c":"#ffe68a"}}>{state}</span>
      </div>
      <div style={{fontWeight:840,fontSize:"clamp(40px, 11vw, 68px)",letterSpacing:"-.04em",lineHeight:1.08,marginTop:4}}>
        {counts?<>{paid.toString()} <span style={{fontWeight:540,color:"#b9d1c9"}}>/ {needed.toString()}</span></>:"—"}
      </div>
      {counts && <Counters seats={paid} total={needed}/>}
      <p style={{fontSize:14,margin:"16px 0 0",lineHeight:1.45}}><strong>{m.title}</strong> {m.testLimit}</p>
    </div>
    <div style={{padding:pad}}>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(126px,100%),1fr))",gap:8}}>
        <Value label={m.perSeat} value={terms?fee(ticket):"—"}/>
        <Value label={live?m.committed:m.target} value={terms?fee(ticket*needed):"—"}/>
      </div>
      {onList!==null && onList>0n && <div style={{...flex,marginTop:16}}><span>{m.roster}</span><b>{onList.toString()}</b></div>}
      {partial && <p role="status" style={{fontSize:14,color:"#825209"}}>{m.partial}</p>}
      {held!==null && !placeholder && <div style={{...flex,marginTop:8}}>
        <span>{m.held}</span><b>{held.toString()}</b></div>}
      {sample && <aside style={{marginTop:18,marginBottom:16,paddingLeft:14,borderLeft:"4px solid #86b440"}}>
        <strong>{m.record}</strong><p style={{margin:"5px 0",fontSize:14,color:faint}}>{m.event}</p>
      </aside>}
      {live && <dl style={{margin:"18px 0"}}><Address label={m.issuedToken} value={issued}/></dl>}
      {!live&&date && <p>{m.deadlineCaption}<br/><b>{date}</b></p>}
      {!live&&counts&&s.launched===false&&until!==null&&<div style={{...slab,margin:"13px 0 18px",fontSize:14}}>
        {until===0n?<><b>{m.joinState}</b>{joinAt&&<p>{m.earliest}<br/>{joinAt}</p>} {m.beforeFreeze}</>:
        closed?<>{m.past}</>:s.creatorSeated===false?<>{m.creatorNext}</>:<>{m.payNext}</>}
      </div>}
      <Records m={m} start={launch===cases[1]?1:launch===cases[2]?2:0}/>
      <button type="button" style={fold} aria-expanded={more} onClick={()=>setMore(!more)}>
        <span>{m.how}</span><span aria-hidden="true">{more?"−":"+"}</span>
      </button>
      {more && <ol style={{listStyle:"none",padding:0,margin:"4px 0 20px"}}>
        <Step n="01" label={m.list} detail={m.first}/><Step n="02" label={m.pay} detail={m.second}/>
        <Step n="03" label={m.liquidity} detail={m.third}/>
        <Step n="04" label={m.tradeTax} detail={m.taxSplit}/>
      </ol>}
      <button type="button" style={fold} aria-expanded={addresses} onClick={()=>setAddresses(!addresses)}>
        <span>{m.addresses}</span><span aria-hidden="true">{addresses?"−":"+"}</span>
      </button>
      {addresses && <dl style={{margin:"0 0 18px"}}><Address label={m.launch} value={launch}/>
        <Address label={m.paidWith} value={quote}/><Address label={m.pool} value={addr(s.pool)}/>
        <Address label={m.cardList} value={addr(s.registry)}/><Address label={m.creator} value={addr(s.creator)}/>
        <Address label={m.via} value={addr(s.hub)}/><Address label={m.factory} value={factory}/></dl>}
      <div style={{fontSize:13,paddingTop:15,borderTop:"1px solid "+line,color:faint}}>
        <strong>{placeholder?m.archived:m.supplied} · {m.verified}</strong>
        <p style={{margin:"5px 0 0"}}>{m.scope}</p>
      </div>
    </div>
  </article>;
}

const receiptSets = [
  [
    [
      "150592022",
      "0x9414634821e386dce06309cdde2ea1f53b1ed9004edcd0b19487df9498f3a612"
    ],
    [
      "150592059",
      "0x70481398bd6b9b1da88b3d0b51d45030a744657ef1ca85501e7b199b7f28309c"
    ],
    [
      "150592059",
      "0x96f90c683deb1cfbd3bbde8bd01563d38c33be11d3d04df29a8bb2cad312de36"
    ],
    [
      "150592059",
      "0x9cd80a17c7b225c70ccdc18eb9c6a7eac356f820e9fcef6804cf29e73f40ebf8"
    ],
    [
      "150592059",
      "0x556abb1fbf4720dd3871d9b347669111ec7f9cf7f2b7b5d2c0c7ffd64bb539f8"
    ],
    [
      "150592069",
      "0x046d8ac46a7eedec37d92ac4b10b2b33d25dd33afbdbec45eb117fbc8308f90b"
    ],
    [
      "150592069",
      "0xa85069ad586f4ca1db0010ab4e963d53d4a074755b00ed8f24e1efcaa070fa37"
    ],
    [
      "150592069",
      "0x9532398e5860ed116cf2dbbb06f5cbcdbfcce199405f4b6915502ad30fa5e11c"
    ],
    [
      "150592069",
      "0x939ebd822d68924054364398449d802eac8df616763453408eec118f9bb0be1e"
    ]
  ],
  [
    [
      "150966538",
      "0x1eabd5986f6517f55edeabc5ee167fb3966f1c696d3be1a959d730a8d294c85f"
    ],
    [
      "150966578",
      "0xa68e8d072e9065b17bbf7343460ddabd6b9618a9fcec3fd750385c215e05d49d"
    ],
    [
      "150966616",
      "0xffc87bcf487016f8cd665b6a03bffb58f78de60f8aebc6b1546854b6b415a174"
    ],
    [
      "150966976",
      "0x8268da89a0a68c73861a9edb4dfd7d216061f5878e9ec59713aa3e7c0a42cbef"
    ],
    [
      "150967035",
      "0x35018257591145ba9ef00091d435e422ddcef2d657d19b7f9d9f2076bf623a98"
    ],
    [
      "150967243",
      "0xd89a863691f5413c08d350939184c346f66435758ad393b16b3063e39a0c01c7"
    ],
    [
      "150967357",
      "0x26684d025b60a66942a23e72ccad1583ae5656506bca66464064a9a7859410a9"
    ]
  ],
  [
    [
      "150959808",
      "0xce9f0284f81895d6816d882ec40f6fe7a7ed72537ec0b236c0f2456654ba46dc"
    ],
    [
      "150959975",
      "0x6405f115447c1ed4663e7eaf16df9018ad6e0f823eafd5b4e1cfbb640f36016f"
    ],
    [
      "150967800",
      "0x869bf3e79738055bd3dd2c19acd3d8c1e379f5f92e79e56405c2d14d61cbad5f"
    ],
    [
      "150967810",
      "0x0570d74f6e3d12890017491c0af880c9fcb851d36082e62eaaefd5072db16d51"
    ]
  ]
] as const;
const cases = ["0xebf277bd21d3c57850b15283d610a8ae5310632d", "0xd6136714ee770bfd204075b3a5b4ef3115a5851e", "0x3fe62ba45956864d41ea0e841e886cb88ca9cae5"] as const;

const portal = "0x000042108465206185a077edc3f3fd2b49060000";
const registry = "0x207b3ae2ec3f278bdec42fb8927b14671f412d48";

function HexValue({value}:{value:string}) {
  const pos=Math.ceil(value.length/2);
  return <span style={{userSelect:"all"}}>{value.slice(0,pos)}<wbr/>{value.slice(pos)}</span>;
}

const chip:CSSProperties={padding:"9px 11px",border:"1px solid "+sea,borderRadius:10,background:cream,
  color:sea,fontSize:14,fontWeight:700,fontFamily:"inherit",minHeight:42,cursor:"pointer",textAlign:"left"};
function Records({m,start}:{m:Messages;start:number}){
  const [unfold,setUnfold]=useState(false);
  const [which,setWhich]=useState(start);
  const [row,setRow]=useState(0);
  const examples=[m.five,m.three,m.short];
  const milestones=[
    [m.creatorPaid,m.seat+" 2",m.seat+" 3",m.seat+" 4",m.finalSeat,m.collect+" 2",m.collect+" 3",m.collect+" 4",m.collect+" 5"],
    [m.reserve,m.joined,m.created,m.froze,m.creatorPaid,m.finalSeat,m.collected],
    [m.froze,m.seat+" 2",m.paidBack+" 1",m.paidBack+" 2"],
  ];
  const selected=which===1?receiptSets[1]:which===2?receiptSets[2]:receiptSets[0];
  const labels=which===1?milestones[1]:which===2?milestones[2]:milestones[0];
  const ref=selected.at(row)||selected[0];
  const block=ref[0],hash=ref[1];
  return <div>
    <button type="button" style={fold} aria-expanded={unfold} onClick={()=>setUnfold(!unfold)}>
      <span>{m.receipts}</span><span aria-hidden="true">{unfold?"−":"+"}</span>
    </button>
    {unfold&&<div style={{marginBottom:20}}>
      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
        {examples.map((title,i)=><button type="button" key={i} style={{...chip,background:which===i?sea:cream,color:which===i?cream:sea}}
          aria-pressed={i===which} onClick={()=>{setWhich(i);setRow(0)}}>{title}</button>)}
      </div>
      <p style={{fontSize:14,margin:"12px 0"}}>{which===1?m.threeNote:which===2?m.shortNote:m.fiveNote}</p>
      <dl><Address label={m.caseAddress} value={which===1?cases[1]:which===2?cases[2]:cases[0]}/></dl>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(158px,100%),1fr))",gap:6}}>
        {labels.map((step,i)=><button type="button" key={step} onClick={()=>setRow(i)} aria-pressed={i===row}
          style={{...chip,border:"1px solid "+(i===row?sea:line),background:i===row?"#d9efae":"#eef1e6"}}>
          <span style={{fontSize:12,marginRight:6}}>{i+1}</span>{step}</button>)}
      </div>
      <div aria-live="polite" style={{...slab,marginTop:10}}>
        <strong>{labels.at(row)}</strong>
        <div style={{...eyebrow,margin:"6px 0"}}>{m.blockNumber} {block}</div>
        <code style={mono}><HexValue value={hash}/></code>
      </div>
      <p style={{marginTop:9,fontSize:13,color:faint}}>{m.verifyReceipt}</p>
    </div>}
  </div>;
}

type Wallet = Readonly<{
  account: string | null;
  chainId: number | null;
  pendingHash?: string | null;
  connect(): void;
  switchChain(): Promise<void>;
}>;
type Submission = {
  status:"success"|"pending"|"reverted"|"unverified";
  hash:string;
  launcherAddress?:string;
};
type Parameter = {name:string;type:string;components?:readonly Parameter[]};
type ConfigProps = {
  context:Readonly<{identity:Identity;locale?:string;previewOnly?:boolean}>;
  messages:Messages;
  host?:Readonly<{
    wallet?:Wallet;
    quote?():Promise<string|null>;
    findSalt?():Promise<string>;
    encode?(parameters:readonly Parameter[],values:readonly unknown[]):string;
    submit?(input:{kind:"create";configuration:string;valueWei:string}):Promise<Submission>;
    checkReceipt?(hash:string):Promise<Submission>;
    openLauncher?(address:string):void;
  }>;
};
type Draft={name:string;symbol:string;people:string;ticket:string;join:string;back:string};
type Prepared={configuration:string;salt:string;account:string;fee:string};
const tuple:readonly Parameter[]=[{name:"config",type:"tuple",components:[
  {name:"name",type:"string"},{name:"symbol",type:"string"},{name:"meta",type:"string"},
  {name:"salt",type:"bytes32"},{name:"quoteToken",type:"address"},{name:"people",type:"uint256"},
  {name:"ticket",type:"uint256"},{name:"joinSeconds",type:"uint256"},{name:"backSeconds",type:"uint256"},
]}];
const empty:Draft={name:"",symbol:"",people:"5",ticket:"400",join:"3600",back:"86400"};
const box:CSSProperties={boxSizing:"border-box",width:"100%",color:ink,fontFamily:"inherit",fontSize:16,
  background:"#fff",border:"1px solid #879e90",borderRadius:9,padding:"10px 11px",minHeight:46,margin:"5px 0 0"};
const field:CSSProperties={color:faint,fontSize:14,fontWeight:700,display:"block",minWidth:0};
const grid:CSSProperties={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(204px,100%),1fr))",gap:14};
const summaryGrid:CSSProperties={...grid,gridTemplateColumns:"repeat(auto-fit,minmax(min(141px,100%),1fr))",gap:9};
const go:CSSProperties={...chip,fontWeight:780,fontSize:16,color:cream,background:sea,width:"100%",minHeight:50,
  cursor:"pointer",margin:"12px 0 0",textAlign:"center"};
const hashOK=(v?:string|null):v is string=>typeof v==="string"&&/^0x(?!0{64}$)[a-f0-9]{64}$/i.test(v);
const feeOK=(v?:string|null)=>{const a=uint(v);return a!==null&&a<=5000000000000000n};
function hourLabel(k:string,m:Messages){
  return k==="0"?m.nowAllowed:k==="3600"?m.hour:k==="86400"?m.day:k==="259200"?m.threeDays:m.week;
}
function parseDraft(d:Draft,m:Messages){
  const name=d.name.trim(),symbol=d.symbol.trim();
  const people=uint(d.people),price=uint(d.ticket);
  if(!name||name.length>32||!/^[\p{L}\p{N}][\p{L}\p{N} .-]*$/u.test(name)||name.endsWith(".")||name.endsWith("-")||
     Array.from(name).reduce((n,c)=>n+(c.charCodeAt(0)<128?1:c.charCodeAt(0)<2048?2:c.length===1?3:4),0)>64) return {error:m.nameHelp};
  if(!/^[A-Z][A-Z0-9]{0,11}$/.test(symbol))return {error:m.symbolHelp};
  if(!people||people<3n||people>30n)return {error:m.seatHelp};
  if(!price||price>2000n)return {error:m.priceHelp};
  if(people*price<1650n||people*price>10000n)return {error:m.totalHelp};
  if(!["0","3600","86400","259200"].includes(d.join)||!["3600","86400","259200","604800"].includes(d.back))return {error:m.timeHelp};
  return {values:{name,symbol,meta:"",quoteToken:dollar,people,ticket:price*10n**18n,joinSeconds:BigInt(d.join),backSeconds:BigInt(d.back)}};
}
function receiptText(t:Submission,m:Messages){
  if(t.status==="success")return addr(t.launcherAddress)?m.createdOK:m.unknownTx;
  return t.status==="reverted"?m.reverted:t.status==="pending"?m.pendingTx:m.unknownTx;
}
function validResponse(x?:Submission|null):x is Submission {
  return !!x&&hashOK(x.hash)&&["success","pending","reverted","unverified"].includes(x.status);
}

export function LauncherConfig({context,messages,host}:ConfigProps){
  const m=messages;
  const [form,setForm]=useState<Draft>(empty);
  const [review,setReview]=useState(false);
  const [consent,setConsent]=useState<string|null>(null);
  const [fee,setFee]=useState<string|null>(null);
  const [prepared,setPrepared]=useState<Prepared|null>(null);
  const [receipt,setReceipt]=useState<Submission|null>(null);
  const [owner,setOwner]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [problem,setProblem]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const current=useRef("");
  const account=addr(host?.wallet?.account),chain=host?.wallet?.chainId;
  const joined=!!account&&consent===account;
  const correct=supported(context.identity);
  const ready=!!host?.wallet&&!!host?.quote&&!!host?.encode&&!!host?.findSalt&&!!host?.submit;
  current.current=correct&&ready&&chain===97&&account?account:"";
  const pendingHash=host?.wallet?.pendingHash;
  const pending=hashOK(pendingHash)&&receipt?.hash.toLowerCase()!==pendingHash.toLowerCase();
  const wrongAccount=!!prepared&&prepared.account!==account;
  const signedIn=!!account&&chain===97;
  const active=!!prepared&&signedIn&&!wrongAccount;
  const created=receipt?.status==="success"?addr(receipt.launcherAddress):null;
  const parsed=parseDraft(form,m);
  const n=uint(form.people),p=uint(form.ticket);
  const total=n&&p&&n<=30n&&p<=2000n?(n*p).toString():null;
  const amount=fee&&feeOK(fee)?units(BigInt(fee))+" tBNB":m.notQuoted;
  if(!correct)return <Intro text={m.badIdentity}/>;
  function edit(){
    if(lock.current||receipt||problem)return;
    setReview(false);setPrepared(null);setError("");setConsent(null);setFee(null);
  }
  function change(next:Draft){if(!lock.current){setForm(next);setError("")}}
  function begin(){
    if(lock.current)return false;
    lock.current=true;setBusy(true);setError("");return true;
  }
  function end(){lock.current=false;setBusy(false)}
  async function reviewTerms(){
    if(busy||review||problem||receipt)return;
    if(!parsed.values){setError(parsed.error||m.nameHelp);return}
    if(!begin())return;
    setPrepared(null);setConsent(null);
    try{
      const quote=await host?.quote?.();
      setFee(feeOK(quote)&&quote?quote:null);
      if(ready&&!feeOK(quote))setError(m.feeError);
    }catch{setError(m.feeError)}
    finally{setReview(true);end()}
  }
  async function proceed(){
    if(!ready||!review||!parsed.values||receipt||problem||pending||lock.current)return;
    if(!begin())return;
    let submitting=false;
    try{
      if(!account){host?.wallet?.connect();return}
      if(chain!==97){await host?.wallet?.switchChain();return}
      if(!joined||!fee||wrongAccount||!active){
        setPrepared(null);
        const quote=await host?.quote?.();
        if(!feeOK(quote)||!quote){setError(m.feeError);setFee(null);return}
        if(quote!==fee){setFee(quote);setError(m.feeChanged);return}
        if(current.current!==account){setError(m.changed);return}
        if(!joined){setError(m.mustJoin);return}
        const salt=await host?.findSalt?.();
        if(!hashOK(salt)||current.current!==account){setError(m.prepError);return}
        const configuration=host?.encode?.(tuple,[{...parsed.values,salt}]);
        if(!configuration||!/^0x(?:[a-f0-9]{64}){15,20}$/i.test(configuration)){setError(m.prepError);return}
        setPrepared({configuration,salt,account,fee:quote});
        return;
      }
      if(!prepared||!active||!joined||prepared.fee!==fee||current.current!==account)return;
      const quote=await host?.quote?.();
      if(!feeOK(quote)||quote!==fee){
        setPrepared(null);setFee(quote&&feeOK(quote)?quote:null);setError(feeOK(quote)?m.feeChanged:m.feeError);return;
      }
      if(current.current!==account||host?.wallet?.chainId!==97||addr(host?.wallet?.account)!==account||
         hashOK(host?.wallet?.pendingHash)){setPrepared(null);setError(m.changed);return}
      submitting=true;setOwner(account);
      const result=await host?.submit?.({kind:"create",configuration:prepared.configuration,valueWei:prepared.fee});
      setPrepared(null);
      if(validResponse(result))setReceipt(result);else setProblem(m.checkWallet);
    }catch{
      setPrepared(null);
      if(submitting)setProblem(m.checkWallet);else setError(m.prepError);
    }finally{end()}
  }
  async function recheck(){
    if(!receipt||!host?.checkReceipt||!signedIn||owner!==account||!begin())return;
    try{
      const r=await host?.checkReceipt?.(receipt.hash);
      if(validResponse(r)&&r.hash.toLowerCase()===receipt.hash.toLowerCase())setReceipt(r);
      else setError(m.receiptError);
    }catch{setError(m.receiptError)}
    finally{end()}
  }
  const actionLabel=!account?m.connect:chain!==97?m.switchChain:!fee?m.getQuote:active?m.confirmTx:m.prepare;
  const locked=busy||pending||(signedIn&&!!fee&&!joined);
  return <section style={shell}>
    <div style={{background:"#103f35",borderRadius:"17px 17px 0 0",padding:pad,color:cream}}>
      <div style={flex}><strong style={{fontWeight:850,letterSpacing:"-.045em",fontSize:23}}>Headcount</strong>
        <span style={{...eyebrow,color:"#cae8dc"}}>{m.network}</span></div>
      <h2 style={{fontSize:"clamp(23px,6.6vw,32px)",lineHeight:1.16,color:cream,letterSpacing:"-.035em",margin:"22px 0 8px"}}>
        {receipt||problem?m.resultHeading:review?m.review:m.configure}</h2>
      <p style={{margin:0,fontSize:14}}>{m.tagline}</p>
      {n!==null&&n>=3n&&n<=30n&&<Counters seats={0n} total={n}/>}
    </div>
    <div style={{padding:pad}}>
      {!review?<div>
        <div style={grid}>
          <label style={field}>{m.name}<input style={box} value={form.name} maxLength={32} placeholder="Garden Club" disabled={busy}
            onChange={e=>change({...form,name:e.currentTarget.value})}/></label>
          <label style={field}>{m.symbol}<input style={box} value={form.symbol} maxLength={12} placeholder="GARDEN" disabled={busy}
            onChange={e=>change({...form,symbol:e.currentTarget.value.toUpperCase()})}/></label>
          <label style={field}>{m.numberSeats}<input style={box} value={form.people} inputMode="numeric" maxLength={3} disabled={busy}
            onChange={e=>change({...form,people:e.currentTarget.value})}/></label>
          <label style={field}>{m.ticketTest}<input style={box} value={form.ticket} inputMode="numeric" maxLength={5} disabled={busy}
            onChange={e=>change({...form,ticket:e.currentTarget.value})}/></label>
          <label style={field}>{m.joinPeriod}<select style={box} value={form.join} disabled={busy}
            onChange={e=>change({...form,join:e.currentTarget.value})}>
            {["0","3600","86400","259200"].map(k=><option key={k} value={k}>{hourLabel(k,m)}</option>)}
          </select></label>
          <label style={field}>{m.salePeriod}<select style={box} value={form.back} disabled={busy}
            onChange={e=>change({...form,back:e.currentTarget.value})}>
            {["3600","86400","259200","604800"].map(k=><option key={k} value={k}>{hourLabel(k,m)}</option>)}
          </select></label>
        </div>
        <p style={{fontSize:14,color:faint}}>{m.limits}</p>
      </div>:<div>
        <div style={{...flex,marginBottom:12}}><strong style={{fontSize:20}}>{form.name.trim()} · {form.symbol}</strong>
          {!receipt&&!problem&&<button type="button" disabled={busy} style={chip} onClick={edit}>{m.edit}</button>}</div>
        <div style={{...summaryGrid,marginBottom:10}}>
          <Value label={m.numberSeats} value={form.people}/><Value label={m.perSeat} value={form.ticket+" "+m.testUsd}/>
          <Value label={m.joinPeriod} value={hourLabel(form.join,m)}/><Value label={m.salePeriod} value={hourLabel(form.back,m)}/>
        </div>
      </div>}
      <div style={{...summaryGrid,margin:"0 0 12px"}}>
        <Value label={m.target} value={total?total+" "+m.testUsd:"—"}/>
        <Value label={m.minCards} value={n!==null&&n>=3n&&n<=30n?(n*2n).toString():"—"}/>
      </div>
      {!review&&<><p style={{fontSize:14}}>{m.beforeCreate}</p>
        <button type="button" disabled={busy} style={go} onClick={reviewTerms}>{busy?m.working:m.review}</button>
        {!ready&&<p role="status">{m.noWallet}</p>}</>}
      {review&&<div>
        <div style={{...slab,marginTop:10}}>
          <div style={flex}><strong>{m.creationFee}</strong><b>{amount}</b></div>
          <div style={{fontSize:13,marginTop:5}}>{m.feeNote}</div>
        </div>
        <p style={{fontSize:14}}>{m.shareSplit}</p>
        <p style={{fontSize:14}}><strong>{m.tradeTax}</strong> · {m.taxSplit}</p>
        <dl style={{marginBottom:12}}>
          <Address label={m.creator} value={owner||account}/>
          <Address label={m.via} value={portal}/>
          <Address label={m.factory} value={factory}/>
          <Address label={m.paidWith} value={dollar}/>
          {active&&prepared&&<Address label={m.salt} value={prepared.salt}/>}
        </dl>
        {receipt?<div role="status" style={slab}>
          <strong>{receiptText(receipt,m)}</strong>
          <dl><Address label={m.txHash} value={receipt.hash}/><Address label={m.launch} value={created}/></dl>
          {created&&<><p>{m.afterCreate}</p>{host?.openLauncher&&<button type="button" style={chip}
            onClick={()=>host?.openLauncher?.(created)}>{m.openDetails}</button>}</>}
          {!created&&receipt.status!=="reverted"&&host?.checkReceipt&&
            <button type="button" style={chip} disabled={busy||owner!==account||!signedIn} onClick={recheck}>{m.checkAgain}</button>}
          {owner!==account&&<p>{m.changed}</p>}
          {receipt.status==="reverted"&&!pending&&<button type="button" style={chip} disabled={busy} onClick={()=>{
            setReceipt(null);setOwner(null);setReview(false);setFee(null);setConsent(null);setError("");
          }}>{m.edit}</button>}
        </div>:problem?<p role="alert">{problem}</p>:!ready?<p role="status">{m.noWallet}</p>:<>
          <p style={{fontSize:14}}>{m.mustJoin}</p>
          {signedIn&&<label style={{display:"flex",gap:9,alignItems:"flex-start",fontSize:14}}>
            <input type="checkbox" checked={joined} disabled={busy} style={{width:21,height:21,flexShrink:0,margin:"1px 0"}}
              onChange={e=>{setConsent(e.currentTarget.checked?account:null);setPrepared(null);setError("")}}/>
            <span>{m.ack}</span></label>}
          {wrongAccount&&<p role="alert">{m.changed}</p>}
          {pending&&<p role="status">{m.otherTx}<code style={mono}>{pendingHash}</code></p>}
          <button type="button" style={{...go,opacity:locked?0.65:1,cursor:locked?"default":"pointer"}}
            disabled={locked} onClick={proceed}>{busy?m.working:actionLabel}{active?" · "+amount:""}</button>
        </>}
      </div>}
      {error&&<p role="alert" style={{fontSize:15,color:"#9c2f0c",fontWeight:650}}>{error}</p>}
      <p style={{margin:"18px 0 0",color:faint,fontSize:13}}>{m.privacy}</p>
    </div>
  </section>;
}
