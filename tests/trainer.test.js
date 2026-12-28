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
