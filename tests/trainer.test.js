// node --test tests/trainer.test.js
const {test} = require('node:test');
const assert = require('node:assert/strict');
const E = require('../trainer-engine.js');
const standard=[64,59,55,50,45,40], dropD=[64,59,55,50,45,38];
const scale={0:'1',2:'2',4:'3',7:'5',9:'6'};
const base={mode:'notes',level:2,direction:'mix',span:'0-11',anchor:'both'};
const settings={mode:'combo',lo:1,hi:15,tonic:0,move:'adjacent',seed:873,bars:2,alternate:true,beats:'3',tones:'3'};
const chord={intervals:['1','♭3','5','♭7'],midi:[57,60,64,67]};
const step={beat:0,chord};
test('The cue moves for both beats and only lights up on the target',()=>{
    assert.equal(E.leadBeats,2);
    assert.equal(E.cuePhase(2.001),null);
    assert.deepEqual(E.cuePhase(2),{rotation:0,size:1.52,landed:false,pulse:0});
    assert.deepEqual(E.cuePhase(1),{rotation:45,size:1.26,landed:false,pulse:0});
    assert.equal(E.cuePhase(.00001).landed,false);
    assert.deepEqual(E.cuePhase(0),{rotation:90,size:1,landed:true,pulse:0});
    assert.deepEqual(E.cuePhase(-.225),{rotation:90,size:1,landed:true,pulse:.5});
    assert.equal(E.cuePhase(-.45),null);
});
test('The dial follows elapsed beats at different tempos even when frames are skipped',()=>{
    for (const bpm of [60,90,120,180,240]) {
        const seconds=60/bpm;
        let previous=E.cuePhase(2);
        for(const frame of [.125,.7,1.1,1.9,2]) {
            const elapsed=frame*seconds;
            const now=E.cuePhase(2-elapsed/seconds);
            assert.ok(now.rotation>previous.rotation && now.size<previous.size);
            assert.ok(Math.abs(now.rotation-45*frame)<1e-7);
            assert.equal(now.landed,frame===2);
            previous=now;
        }
    }
});
test('Each question has exactly one answer per requested string in each range',()=>{
    for(const tuning of [standard,dropD]) for(const span of ['0-11','1-12','12-23','13-24']) {
        for(const level of [1,2,3,4,5,6]) {
            const deck=E.deck(tuning,{...base,level,span});
            assert.equal(deck.length,[0,14,28,48,84,144,144][level]);
            assert.equal(new Set(deck.map(c=>c.type+c.to.s+'-'+c.to.pc)).size,deck.length);
            for(const q of deck) assert.equal(q.to.midi,tuning[q.to.s]+q.to.f);
        }
    }
});
test('Octaves, unisons, and tracing tonic use current tuning and genuinely different strings',()=>{
    for(const tuning of [standard,dropD]) for (const jump of ['same','up','down','trace']) {
        const qs=E.deck(tuning,{...base,mode:'octave',jump});
        assert.ok(qs.length);
        for (const {from:a,to:b} of qs) {
            assert.notEqual(a.s,b.s);
            assert.equal(a.pc,b.pc);
            if(jump!=='trace') assert.equal(b.midi-a.midi,{same:0,up:12,down:-12}[jump]);
            else assert.ok(a.s>=4);
        }
    }
});
test('Interval training never substitutes another pitch for the given relative degree',()=>{
    for (const anchor of ['5','6','both']) for(const level of [1,2,3,4,5]) {
        const cards=E.deck(standard,{...base,mode:'interval',anchor,level});
        assert.equal(new Set(cards.map(c=>c.degree)).size,[0,3,5,7,10,12][level]);
        for(const {to,from,degree} of cards) {
            if(anchor!=='both') assert.equal(from.s+1,+anchor);
            assert.equal(to.midi-from.midi,E.chromatic.indexOf(degree)||12);
            assert.ok(Math.abs(to.f-from.f)<=4);
        }
    }
});
test('Slow or missed answers come due before fast answers. Recent cards are avoided.',()=>{
    const fast=E.review(null,true,550,0);
    const slow=E.review(null,true,3500,0);
    const missed=E.review(fast,false,2500,0);
    assert.ok(fast.due>slow.due && fast.due>missed.due);
    assert.ok(E.review(fast,true,600,0).due>fast.due);
    const cards=[{id:'fast'},{id:'slow'},{id:'missed'}];
    assert.equal(E.choose(cards,{fast,slow,missed},['missed','slow'],()=>0,0).id,'fast');
    assert.notEqual(E.choose(cards,{fast,slow,missed},[],()=>.25,0).id,'fast');
});
test('Alternating free bars and beat 3 chord targets stay inside the active position',()=>{
    for (const move of ['random','adjacent','linear','octaves','custom']) {
        const cfg={...settings,move,hi:move==='octaves'?5:12,lo2:12,hi2:16};
        const zones=E.regions(E.board(standard),scale,cfg);
        assert.ok(zones.length>=2);
        let last;
        for(let bar=0;bar<60;bar++) {
            for(let beat=0;beat<4;beat++) {
                const goal=E.plan(cfg,zones,step,bar,beat);
                if(bar%2===0 || beat!==2) assert.equal(goal.point,undefined);
                else {
                    assert.equal(goal.point.pc,0);
                    assert.equal(goal.role,'♭3');
                    assert.ok(goal.zone.points.includes(goal.point));
                    assert.notEqual(last,goal.zone);
                    last=goal.zone;
                }
            }
        }
    }
});
test('No invented 3rd over sus chords. Split bars, altered chords and two targets work.',()=>{
    const cfg={...settings,alternate:false,beats:'13'};
    const zones=E.regions(E.board(standard),scale,cfg);
    const sus={beat:0,chord:{intervals:['1','4','5'],midi:[60,65,67]}};
    assert.equal(E.plan(cfg,zones,sus,0,0).rest,true);
    const d={beat:2,chord:{intervals:['1','3','5'],midi:[62,66,69]}};
    assert.equal(E.plan(cfg,zones,d,0,2).point.pc,6);
    assert.equal(E.plan(cfg,zones,d,0,3).point,undefined);
    cfg.beats='change'; d.beat=1;
    assert.equal(E.plan(cfg,zones,d,0,1).point.pc,6);
    assert.equal(E.plan(cfg,zones,d,0,2).point,undefined);
});

const full=Object.fromEntries(E.natural.map(n=>[n,true]));
const minorFull={0:'1',2:'2',3:'♭3',5:'4',7:'5',8:'♭6',10:'♭7'};
const minorPenta={0:'1',3:'♭3',5:'4',7:'5',10:'♭7'};
const diag={...settings,move:'diag5',tonic:48};
const byString=z=>Array.from({length:6},(_,s)=>z.points.filter(p=>p.s===s).map(p=>p.f));

test('The C major paths exactly reproduce the two diagonal fingerings, including B-string compensation',()=>{
    const cells=E.board(standard);
    const [five,six]=E.regions(cells,full,diag);
    assert.deepEqual(byString(five),[[7,8,10,12,13],[8,10],[4,5,7,9,10],[5,7],[2,3,5,7,8],[]]);
    assert.deepEqual(byString(six),[[15,17],[12,13,15,17,18],[12,14],[9,10,12,14,15],[10,12],[7,8,10,12,13]]);
    const [a,b]=E.regions(cells,scale,diag);
    assert.deepEqual(byString(a),[[8,10,12],[8,10],[5,7,9],[5,7],[3,5,7],[]]);
    assert.deepEqual(byString(b),[[15,17],[13,15,17],[12,14],[10,12,14],[10,12],[8,10,12]]);
    assert.deepEqual(E.bridge(five,six,48).map(E.loc),['2-5','3-10']);
    assert.deepEqual(E.bridge(five,six,57).map(E.loc),['3-7','4-12']);
});

test('Relative keys share coordinates for all 12 keys, both scales, and both starting strings',()=>{
    const cells=E.board(standard);
    for (let tonic=48;tonic<60;tonic++) for(const [major,minor] of [[full,minorFull],[scale,minorPenta]]) {
        const zones=E.regions(cells,major,{...diag,tonic});
        const relative=E.regions(cells,minor,{...diag,minor:true,tonic:tonic+9});
        assert.deepEqual(zones,relative);
        assert.deepEqual(zones.map(z=>z.points.length),major===full?[19,21]:[13,15]);
        for(const z of zones) {
            assert.equal(z.anchor.pc,E.mod(tonic));
            assert.ok(z.anchor.f>=1 && z.anchor.f<=12 && z.lo>=0 && z.hi<=24);
            assert.equal(new Set(z.points.map(p=>p.midi)).size,z.points.length);
            for (const p of z.points) {
                assert.ok(major[E.mod(p.midi-tonic)]);
                assert.ok(minor[E.mod(p.midi-tonic-9)]);
            }
        }
        for(const root of [tonic,tonic+9]) {
            const [p,q]=E.bridge(zones[0],zones[1],root);
            assert.deepEqual(E.bridge(zones[1],zones[0],root),[q,p]);
            assert.equal(p.midi,q.midi);
            assert.notEqual(p.s,q.s);
            assert.equal(p.pc,E.mod(root));
        }
    }
});

const moving={...diag,mode:'move',move:'diagonal'};
test('04 C major includes the high C at 5/15 with only the out-of-range F omitted',()=>{
    const cells=E.board(standard);
    const zones=E.regions(cells,full,moving);
    assert.deepEqual(zones.map(z=>E.loc(z.anchor)),['4-3','5-8','4-15']);
    assert.deepEqual(zones.map(z=>[z.lo,z.hi,z.points.length]),[[2,13,19],[7,18,21],[14,24,18]]);
    assert.deepEqual(byString(zones[2]),[[19,20,22,24],[20,22],[16,17,19,21,22],[17,19],[14,15,17,19,20],[]]);
    const penta=E.regions(cells,scale,moving);
    assert.deepEqual(byString(penta[2]),byString(penta[0]).map(row=>row.map(f=>f+12)));
    for (const bars of [1,2,4]) {
        for (const [i,order] of [[0,[0,1,2,1,0]],[1,[1,2,1,0,1]],[2,[2,1,0,1,2]]]) {
            const cfg={...moving,bars,startAnchor:E.loc(zones[i].anchor)};
            for(let b=0;b<order.length*bars;b++) {
                const a=E.plan(cfg,zones,step,b,2);
                assert.equal(a.zone,zones[order[Math.floor(b/bars)]]);
                assert.ok(a.free && !a.point);
            }
        }
    }
});

test('04 can traverse at least three positions per key, including relative minor and both pentatonics',()=>{
    const cells=E.board(standard);
    for(let tonic=48;tonic<60;tonic++) {
        const cfg={...moving,tonic};
        const expected=E.regions(cells,full,cfg).map(z=>z.anchor.f);
        assert.ok(expected.length>=3);
        assert.deepEqual(expected,[...new Set(expected)].sort((a,b)=>a-b));
        for (const [major,minor] of [[full,minorFull],[scale,minorPenta]]) {
            const zones=E.regions(cells,major,cfg);
            assert.deepEqual(zones,E.regions(cells,minor,{...cfg,minor:true,tonic:tonic+9}));
            assert.deepEqual(zones.map(z=>z.anchor.f),expected);
            for (const [i,z] of zones.entries()) {
                assert.ok(z.lo>=0 && z.hi<=24 && z.points.includes(z.anchor));
                assert.ok(z.points.every(p=>major[E.mod(p.midi-tonic)]));
                for (const offset of [...Object.keys(major).map(Number),12])
                    assert.ok(z.points.some(p=>p.midi===z.anchor.midi+offset));
                if (!i) continue;
                for(const root of [tonic,tonic+9]) {
                    const [p,q]=E.bridge(zones[i-1],z,root);
                    assert.ok(p.midi===q.midi && p.s!==q.s && p.pc===E.mod(root));
                }
            }
        }
    }
    const drop=E.regions(E.board(dropD),full,moving);
    assert.deepEqual(drop.map(z=>z.anchor.f),[3,10,15]);
    assert.ok(drop.every(z=>z.points.every(p=>p.midi===dropD[p.s]+p.f && p.f<=24)));
});

test('06 keeps its two full shapes and exact chord target coordinates',()=>{
    for (const move of ['diag5','diag6']) {
        for (const bars of [1,2,4]) for (const minor of [true,false]) {
            const cfg={...diag,move,bars,minor,tonic:minor?57:48,alternate:false};
            const zones=E.regions(E.board(standard),minor?minorFull:full,cfg);
            const first=move==='diag5'?5:6;
            assert.equal(zones.length,2);
            for(let bar=0;bar<16;bar++) {
                const a=E.plan(cfg,zones,step,bar,2);
                const other=Math.floor(bar/bars)%2;
                assert.equal(a.zone.anchor.s+1,other?11-first:first);
                assert.ok(a.zone.points.includes(a.point));
                assert.equal(a.point.pc,0);
                assert.equal(a.role,'♭3');
                assert.ok(E.matches(a,a.point.midi,a.point));
                assert.ok(!E.matches(a,a.point.midi+12));
                assert.ok(!E.matches(a,a.point.midi,{s:(a.point.s+1)%6,f:a.point.f}));
            }
        }
    }
});

test('05 shows the chosen chord tone at all matching frets even outside the key or a legacy range',()=>{
    const cfg={...diag,mode:'target',lo:5,hi:9,alternate:false};
    for (const tuning of [standard,dropD]) {
        const board=E.board(tuning);
        const zones=E.regions(board,scale,cfg);
        assert.equal(zones.length,1);
        assert.equal(zones[0].points.length,150);
        for (let pc=0;pc<12;pc++) {
            const here={beat:0,chord:{intervals:['1','3','5'],midi:[44+pc,48+pc,51+pc]}};
            const g=E.plan(cfg,zones,here,0,2);
            assert.deepEqual(g.targets,board.filter(p=>p.pc===pc));
            assert.equal(new Set(g.targets.map(p=>p.s)).size,6);
            for (const p of board) {
                assert.equal(E.matches(g,p.midi,p),p.pc===pc);
                assert.equal(E.matches(g,p.midi),p.pc===pc);
            }
        }
        const cMajor={beat:0,chord:{intervals:['1','3','5'],midi:[48,52,55]}};
        const e=E.plan(cfg,zones,cMajor,0,2);
        assert.ok(e.targets.some(p=>p.f===0));
        assert.ok(e.targets.some(p=>p.f===24));
        assert.equal(e.targets.length,tuning===standard?14:13);
        assert.equal(E.plan({...cfg,tones:'7'},zones,cMajor,0,2).reason,'chord');
        assert.ok(!E.plan({...cfg,alternate:true},zones,cMajor,0,2).targets);
    }
});

test('Absent thirds and non-scale notes rest without adding a point or substituting a wrong degree',()=>{
    const cfg={...diag,alternate:false,beats:'change'};
    const cells=E.board(standard), zones=E.regions(cells,scale,cfg);
    const play=intervals=>E.plan(cfg,zones,{beat:0,chord:{intervals,midi:[55,59,62]}},0,0);
    assert.equal(play(['1','3','5']).reason,'position');
    assert.equal(play(['1','4','5']).reason,'chord');
    const e7={beat:0,chord:{intervals:['1','3','5','♭7'],midi:[52,56,59,62]}};
    const am={...cfg,minor:true,tonic:57};
    const naturalMinor=E.regions(cells,minorFull,am);
    assert.equal(E.plan(am,naturalMinor,e7,0,0).reason,'position');
    assert.equal(E.plan({...am,tones:'37'},naturalMinor,e7,0,0).point.pc,2);
});

test('Drop tuning uses actual frequencies, impossible tunings never silently switch to a rectangle',()=>{
    const [five,six]=E.regions(E.board(dropD),full,diag);
    assert.equal(five.anchor.f,3);
    assert.equal(six.anchor.f,10);
    assert.equal(six.anchor.midi,48);
    assert.ok(six.points.every(p=>p.midi===dropD[p.s]+p.f && full[p.pc]));
    assert.deepEqual(E.regions(E.board([71,68,55,50,45,24]),full,diag),[]);
});
