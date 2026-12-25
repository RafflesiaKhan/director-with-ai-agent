import { expect, test } from "bun:test";

test("the editor fit adapter batches timing, audio and production with undo/redo, replay guards and rollback", () => {
	// Isolate browser dependencies while exercising the actual adapter and native move/update/batch/history commands.
	const result = Bun.spawnSync(
		[
			process.execPath,
			"-e",
			`
 import { mock } from "bun:test";
 import { strict as assert } from "node:assert";
 mock.module("@/wasm",()=>({TICKS_PER_SECOND:1000,ZERO_MEDIA_TIME:0,mediaTimeFromSeconds:({seconds})=>Math.round(seconds*1000),mediaTimeToSeconds:({time})=>time/1000,roundMediaTime:({time})=>Math.round(time)}));
 const tracksModule=await import("./src/timeline/track-element-update");
 mock.module("@/timeline",()=>tracksModule);
 mock.module("@/timeline/update-pipeline",()=>({applyElementUpdate:({element,patch})=>({...element,...patch})}));
 mock.module("@/timeline/placement",()=>({validateElementTrackCompatibility:()=>({isValid:true}),buildEmptyTrack:()=>{throw Error("Unexpected track creation")}}));
 mock.module("@/stickers",()=>({searchStickers:async()=>({items:[],total:0,hasMore:false})}));
 mock.module("./src/stickers/build-element",()=>({buildElementFromSticker:async()=>{throw Error("Unexpected sticker")}}));
 mock.module("./src/stickers/stickers-store",()=>({useStickersStore:{getState:()=>({})}}));
 mock.module("@/timeline/element-utils",()=>({buildElementFromMedia:({mediaId,mediaType,name,duration,startTime})=>({type:mediaType,mediaId,name,duration,startTime,trimStart:0,trimEnd:0,sourceDuration:duration,sourceType:"upload",volume:1}),buildGraphicElement:()=>{throw Error("Unexpected graphic")}}));
 mock.module("./src/commands/timeline/element/delete-elements",()=>({DeleteElementsCommand:class{}}));
 let scene,project,assets,job,failInsert=false;
 const selection={getSnapshot:()=>({}),restoreSnapshot:()=>{},applySelectionPatch:()=>({}),getSelectedElements:()=>[]};
 const editor={project:{getActive:()=>project,getActiveOrNull:()=>project,setActiveProject:({project:next})=>{project=next;}},scenes:{getActiveScene:()=>scene,getActiveSceneOrNull:()=>scene},timeline:{updateTracks:(tracks)=>{scene={...scene,tracks};}},media:{getAssets:()=>assets},save:{markDirty:()=>{}},selection,playback:{getCurrentTime:()=>0}};
 mock.module("@/core",()=>({EditorCore:{getInstance:()=>editor}}));
 const {BatchCommand}=await import("./src/commands/batch-command");
 const {UpdateElementsCommand}=await import("./src/commands/timeline/element/update-elements");
 const {MoveElementCommand}=await import("./src/commands/timeline/element/move-elements");
 let sequence=0;
 class InsertElementCommand {
 constructor({element}){this.element=element;this.id="new-audio-"+(++sequence);}
 getElementId(){return this.id;}
 execute(){this.before=scene.tracks;if(failInsert)return;if(this.element.type==="image"&&scene.tracks.main.elements.length===0&&scene.tracks.overlay.every(t=>t.elements.length===0)&&scene.tracks.audio.every(t=>t.elements.length===0)){project={...project,settings:{...project.settings,canvasSize:{width:320,height:180}}};}const audio=scene.tracks.audio[0];scene={...scene,tracks:{...scene.tracks,audio:[{...audio,elements:[...audio.elements,{...this.element,id:this.id}]}]}};}
 undo(){if(this.before)scene={...scene,tracks:this.before};}
 redo(){return this.execute();}
 }
 mock.module("@/commands",()=>({BatchCommand,InsertElementCommand,UpdateElementsCommand,MoveElementCommand}));
 const {CommandManager}=await import("./src/core/managers/commands");
 editor.command=new CommandManager(editor);editor.command.isRippleEnabled=true;
 const {saveDraftVersion,placedDraft}=await import("./src/production/project-draft");
 let production=saveDraftVersion(undefined,{expectedVersion:null,brief:{topic:"Test",audience:"Children",intent:"Story",targetSeconds:8,language:"English",ratio:"16:9",audioMode:"narrator"},arc:"Test",notes:"",scenes:[1,2].map(i=>({id:null,name:"Scene "+i,narration:"Hello",speaker:"Narrator",visual:"A sunrise",setting:"Forest",characters:[],media:"still",motion:"",seconds:4}))});
 production=placedDraft(production,1,production.drafts[0].scenes.map((s,i)=>({storySceneId:s.id,elementId:"visual"+(i+1)})));
 const [first,second]=production.drafts[0].scenes;
 const visual=(id,storySceneId,startTime,type)=>({id,storySceneId,startTime,type,name:id,duration:4000,trimStart:0,trimEnd:0,definitionId:"rectangle",opacity:0});
 scene={id:"classic1",name:"Main scene",tracks:{overlay:[{id:"graphic",name:"Graphic",type:"graphic",elements:[visual("visual1",first.id,0,"graphic")]}],main:{id:"main",name:"Main",type:"video",elements:[visual("visual2",second.id,4000,"image")]},audio:[{id:"audio",name:"Audio",type:"audio",elements:[{...visual("voice2",second.id,4000,"audio"),duration:1500}]}]}};
 project={metadata:{id:"p",name:"Test",updatedAt:new Date()},settings:{},production};
 assets=[{id:"audio1",name:"Saved voice",type:"audio",duration:4.8}];job={status:"READY",mediaId:"audio1",text:"Hello",engine:"omnivoice",voice:"default",provider:"voice-studio",seconds:4.8};
 globalThis.localStorage={getItem:()=>JSON.stringify(job)};
 const {getEditorTools}=await import("./src/director/editor-tools");
 const tools=getEditorTools(editor), input={version:1,sceneId:first.id};
 const initial=JSON.stringify(scene.tracks), initialProduction=JSON.stringify(project.production);
 const observed=await tools.dispatch({id:crypto.randomUUID(),name:"review_scene_voiceover_fit",args:input,target:tools.target()});
 assert.equal(observed.error,undefined);assert.equal(observed.value.id,undefined);assert.equal(observed.value.applied,false);assert.equal(JSON.stringify(scene.tracks),initial);
 const review=await tools.reviewVoiceoverFit(input);assert.equal(review.shifts.length,2);
 const call={id:review.id,name:"apply_scene_voiceover_fit",args:{reviewId:review.id},target:review.target};
 const receipt=await tools.dispatch(call);assert.equal(receipt.error,undefined,receipt.error);
 assert.equal(scene.tracks.overlay[0].elements[0].duration,4800);assert.equal(scene.tracks.main.elements[0].startTime,4800);assert.equal(scene.tracks.audio[0].elements[0].startTime,4800);
 assert.equal(scene.tracks.audio[0].elements.length,2);assert.equal(project.production.drafts[0].scenes[0].voiceover.assetId,"audio1");assert.equal(project.production.drafts[0].scenes[0].estimatedSeconds,4);assert.equal(project.production.drafts[0].scenes[0].timingSource,"measured");assert.equal(assets.length,1);
 assert.deepEqual(await tools.dispatch(call),receipt);assert.equal(scene.tracks.audio[0].elements.length,2);
 editor.command.undo();assert.equal(JSON.stringify(scene.tracks),initial);assert.equal(JSON.stringify(project.production),initialProduction);
 editor.command.redo();assert.equal(scene.tracks.overlay[0].elements[0].duration,4800);assert.equal(scene.tracks.audio[0].elements.length,2);
 const undone=await tools.dispatch({id:crypto.randomUUID(),name:"undo_last_edit",args:{},target:tools.target()});assert.equal(undone.error,undefined);assert.equal(JSON.stringify(scene.tracks),initial);assert.equal(JSON.stringify(project.production),initialProduction);
 const failureReview=await tools.reviewVoiceoverFit(input);failInsert=true;
 const failed=await tools.dispatch({id:failureReview.id,name:"apply_scene_voiceover_fit",args:{reviewId:failureReview.id},target:failureReview.target});
 assert.match(failed.error,/placement failed/);assert.equal(JSON.stringify(scene.tracks),initial);assert.equal(JSON.stringify(project.production),initialProduction);
 failInsert=false;assets[0].file=new File(["audio"],"saved.wav");
 const reuseInput={mediaId:"audio1",startSeconds:8,imageSeconds:null};
 const invoke=(name,args)=>tools.dispatch({id:crypto.randomUUID(),name,args,target:tools.target()});
 assert.match((await invoke("add_project_media",reuseInput)).error,/Search/);
 assert.equal((await invoke("search_project_media",{query:"voice",type:"audio",offset:0})).error,undefined);
 const reuseCall={id:crypto.randomUUID(),name:"add_project_media",args:reuseInput,target:tools.target()};
 const reused=await tools.dispatch(reuseCall);assert.equal(reused.error,undefined,reused.error);assert.equal(reused.value.start,8);assert.equal(reused.value.seconds,4.8);
 assert.equal(scene.tracks.audio[0].elements.length,2);assert.equal(JSON.stringify(project.production),initialProduction);
 assert.deepEqual(await tools.dispatch(reuseCall),reused);assert.equal(scene.tracks.audio[0].elements.length,2);
 editor.command.undo();assert.equal(JSON.stringify(scene.tracks),initial);
 editor.command.redo();assert.equal(scene.tracks.audio[0].elements.length,2);
 assert.equal((await invoke("undo_last_edit",{})).error,undefined);assert.equal(JSON.stringify(scene.tracks),initial);assert.equal(assets.length,1);
 failInsert=true;assert.match((await invoke("add_project_media",reuseInput)).error,/rolled back/);assert.equal(JSON.stringify(scene.tracks),initial);
 failInsert=false;scene={...scene,tracks:{...scene.tracks,main:{...scene.tracks.main,elements:[]},overlay:scene.tracks.overlay.map(t=>({...t,elements:[]})),audio:scene.tracks.audio.map(t=>({...t,elements:[]}))}};
 assets.push({id:"image1",name:"Existing picture",type:"image",file:new File(["svg"],"picture.svg")});
 const empty=JSON.stringify(scene.tracks),settings=JSON.stringify(project.settings);
 assert.equal((await invoke("search_project_media",{query:"picture",type:"image",offset:0})).error,undefined);
 assert.equal((await invoke("add_project_media",{mediaId:"image1",startSeconds:3,imageSeconds:5})).error,undefined);
 assert.equal(project.settings.canvasSize.width,320);
 editor.command.undo();assert.equal(JSON.stringify(scene.tracks),empty);assert.equal(JSON.stringify(project.settings),settings);
 editor.command.redo();assert.equal(project.settings.canvasSize.width,320);
 assert.equal((await invoke("undo_last_edit",{})).error,undefined);assert.equal(JSON.stringify(project.settings),settings);assert.equal(JSON.stringify(scene.tracks),empty);


 `,
		],
		{ cwd: process.cwd() },
	);
	expect(new TextDecoder().decode(result.stderr)).toBe("");
	expect(result.exitCode).toBe(0);
});
