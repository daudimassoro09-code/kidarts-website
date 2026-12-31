import {Client,Storage,Query} from "https://cdn.jsdelivr.net/npm/appwrite@17.0.0/+esm";
const storage=new Storage(new Client().setEndpoint("https://fra.cloud.appwrite.io/v1").setProject("6b339d06002fee283502"));
const BUCKET="artworkimages";
const groups={pencil:"pencilItems",photography:"photographyItems",design:"designItems",videos:"videoItems"};

const style=document.createElement("style");
style.textContent=`
#gallery{padding-left:8px;padding-right:8px}
.portfolio-grid{display:block!important;max-width:540px;margin:auto}
.post{background:#1d1e21;border:1px solid #333;border-radius:10px;overflow:hidden;margin-bottom:26px}
.post-head{display:flex;justify-content:space-between;padding:12px 14px;font-weight:bold;font-size:14px}
.post-head span:last-child{color:#aaa;font-weight:normal}
.slides{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;background:#080808}
.slides::-webkit-scrollbar{display:none}
.slides>*{flex:0 0 100%;width:100%;aspect-ratio:4/5;object-fit:contain;scroll-snap-align:start;scroll-snap-stop:always}
.dots{display:flex;justify-content:center;gap:6px;padding-top:10px}
.dots i{width:7px;height:7px;border-radius:50%;background:#555}
.dots i.on{background:#d8a65c}
.post h3{color:#e0b36d;margin:12px 14px 6px;font-size:16px}
.post p.desc{color:#bbb;margin:0 14px 14px;font-size:14px;line-height:1.5}`;
document.head.append(style);

const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
const decode=v=>{try{return decodeURIComponent(v||"")}catch{return ""}};

function buildPost(post){
  const card=el("article","post"),head=el("div","post-head"),count=el("span"),slides=el("div","slides");
  head.append(el("span","","KIDARTS"),count);
  post.files.sort((a,b)=>a.order-b.order).forEach(({file})=>{
    const video=post.category==="videos",media=el(video?"video":"img");
    if(video){media.controls=true;media.playsInline=true;media.preload="metadata"}else{media.loading="lazy";media.alt=post.title}
    media.src=storage.getFileView(BUCKET,file.$id).toString();
    slides.append(media);
  });
  card.append(head,slides);
  const total=post.files.length;
  if(total>1){
    const dots=el("div","dots");
    post.files.forEach(()=>dots.append(el("i")));
    const show=()=>{const n=Math.round(slides.scrollLeft/(slides.clientWidth||1));count.textContent=(n+1)+"/"+total;[...dots.children].forEach((d,i)=>d.classList.toggle("on",i===n))};
    slides.addEventListener("scroll",show,{passive:true});
    card.append(dots);show();
  }
  card.append(el("h3","",post.title));
  if(post.description)card.append(el("p","desc",post.description));
  return card;
}

try{
  const result=await storage.listFiles(BUCKET,[Query.limit(100),Query.orderDesc("$createdAt")]);
  const posts=new Map();
  for(const file of result.files){
    if(!file.name.startsWith("kidarts-portfolio__"))continue;
    const [,category,title,description,tail=""]=file.name.split("__");
    const group=tail.match(/^g-(\w+)-(\d+)\./);
    const key=group?group[1]:file.$id;
    if(!posts.has(key))posts.set(key,{category,title:decode(title),description:decode(description),files:[]});
    posts.get(key).files.push({file,order:group?Number(group[2]):0});
  }
  for(const [category,id] of Object.entries(groups)){
    const matched=[...posts.values()].filter(p=>p.category===category);
    document.getElementById(id).replaceChildren(...(matched.length?matched.map(buildPost):[el("p","portfolio-empty","New work coming soon.")]));
  }
}catch(error){
  console.error(error);
  Object.values(groups).forEach(id=>document.getElementById(id).textContent="Portfolio is temporarily unavailable.");
}
