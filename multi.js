import {Client,Storage,ID,Permission,Role} from "https://cdn.jsdelivr.net/npm/appwrite@17.0.0/+esm";
const storage=new Storage(new Client().setEndpoint("https://fra.cloud.appwrite.io/v1").setProject("6b339d06002fee283502"));
const BUCKET="artworkimages";
const $=id=>document.getElementById(id);
const picker=$("portfolioFile");
picker.multiple=true;
picker.addEventListener("change",()=>{
  if(picker.files.length>1)setTimeout(()=>$("portfolioFileInfo").textContent=picker.files.length+" pictures selected. They will be one post, in the order picked.");
});

// Replaces the old one-file publish
document.addEventListener("submit",async event=>{
  if(event.target.id!=="portfolioForm")return;
  event.preventDefault();event.stopPropagation();
  const files=[...picker.files],category=$("portfolioCategory").value,button=$("portfolioUploadButton"),message=$("portfolioMessage");
  const video=category==="videos";
  if(!files.length||files.length>10){message.textContent="Choose 1 to 10 files.";return}
  if(files.some(f=>!(f.type||"").startsWith(video?"video/":"image/")&&!(video?/\.(mp4|webm|mov)$/i:/\.(png|jpe?g|webp|gif)$/i).test(f.name))){message.textContent=video?"Choose videos only.":"Choose pictures only.";return}
  const clean=(v,n)=>encodeURIComponent(v.trim().slice(0,n).replace(/_/g," "));
  const base="kidarts-portfolio__"+category+"__"+clean($("portfolioTitle").value,30)+"__"+clean($("portfolioDescription").value,70)+"__g-"+Date.now().toString(36)+"-";
  const read=[Permission.read(Role.any())],done=[];
  button.disabled=true;
  try{
    for(const [i,file] of files.entries()){
      message.textContent="Uploading "+(i+1)+" of "+files.length+"...";
      const uploaded=await storage.createFile(BUCKET,ID.unique(),file,read);
      done.push(uploaded.$id);
      const ext=(file.name.match(/\.[a-z0-9]{1,10}$/i)||[video?".mp4":".jpg"])[0];
      await storage.updateFile(BUCKET,uploaded.$id,base+i+ext,read);
    }
    event.target.reset();
    $("portfolioImagePreview").style.display="none";$("portfolioVideoPreview").style.display="none";
    $("portfolioFileInfo").textContent="";
    message.textContent="Published successfully. Tap Refresh to see it in your list.";
  }catch(error){
    for(const id of done)await storage.deleteFile(BUCKET,id).catch(()=>{});
    message.textContent="Upload failed: "+error.message;
  }finally{button.disabled=false}
},true);
