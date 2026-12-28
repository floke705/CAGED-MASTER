// 훈련에 사용하는 지판 좌표는 내부적으로 0번부터 센다. s=0은 기타 1번줄.
const TrainerEngine = (() => {
    'use strict';
    const mod = (n, m = 12) => ((n % m) + m) % m;
    const chromatic = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'];
    const natural = [0, 2, 4, 5, 7, 9, 11];
    const intervals = [[0,4,7], [0,2,4,7,9], natural, [...natural,3,8,10], [...chromatic.keys()]];
    const loc = p => p.s + '-' + p.f;
    function board(tuning, lo = 0, hi = 24) {
        return tuning.flatMap((open, s) => Array.from({length:hi-lo+1}, (_, i) => {
            const f = lo+i, midi = open+f;
            return {s, f, midi, pc:mod(midi)};
        }));
    }

    // 동일한 줄에서 12프렛 차이 나는 두 정답을 동시에 출제하지 않는다.
    function deck(tuning, cfg) {
        const [lo, hi] = cfg.span.split('-').map(Number);
        const cells = board(tuning,lo,hi), cards = [];
        const add = (type, to, from = null, degree = '') => {
            const id = [type,from ? loc(from) : 'x',loc(to),to.midi,degree].join('/');
            cards.push({id,type,from,to,degree});
        };
        const n = +cfg.level;
        if (cfg.mode === 'notes') {
            for (const p of cells) {
                if (p.s < (n === 1 ? 5 : n <= 3 ? 4 : 0)) continue;
                if ([1,2,4].includes(n) && !natural.includes(p.pc)) continue;
                if (cfg.direction !== 'read') add('find',p);
                if (cfg.direction !== 'find') add('read',p);
            }
        } else if (cfg.mode === 'octave') {
            for (const a of cells) for (const b of cells) {
                if (a.s === b.s) continue;
                const delta = b.midi-a.midi;
                if (cfg.jump === 'same' && !delta) add('same',b,a);
                if (cfg.jump === 'up' && delta === 12) add('up',b,a);
                if (cfg.jump === 'down' && delta === -12) add('down',b,a);
                if (cfg.jump === 'trace' && a.s >= 4 && !mod(delta)) add('trace',b,a);
            }
        } else {
            for (const a of cells) {
                if (a.s < 4 || (cfg.anchor !== 'both' && a.s+1 !== +cfg.anchor)) continue;
                for (const b of cells) {
                    const d = b.midi-a.midi;
                    if (d <= 0 || d > 12 || Math.abs(b.f-a.f)>4) continue;
                    if (intervals[n-1].includes(d%12)) add('interval',b,a,chromatic[d%12]);
                }
            }
        }
        return cards;
    }

    // 틀리거나 느렸던 카드를 우선하되, 직전 두 문제는 가능한 한 피한다.
    function choose(cards, reviews, recent, random = Math.random, now = Date.now()) {
        const pool = cards.length>recent.length ? cards.filter(c=>!recent.includes(c.id)) : cards;
        let total = 0;
        const weights = pool.map(c => {
            const r = reviews[c.id];
            const w = !r ? 1 : (now >= r.due ? 2 : .08) * (1+Math.min(5,r.slow/1500)+3*(1-r.hit/r.n));
            total += w;
            return w;
        });
        let pick = random()*total;
        return pool.find((_,i)=>(pick-=weights[i])<0) || pool.at(-1);
    }
    function review(prev, ok, ms, now=Date.now()) {
        const {n=0,hit=0,streak=0,slow=0} = prev || {};
        const next = ok && ms<3000 ? Math.min(streak+1,6) : 0;
        const delay = [0, 10, 60, 1440, 4320, 10080, 20160][next];
        return {n:n+1,hit:hit+Number(ok),streak:next,
            slow:Math.round(n ? slow*.65+ms*.35 : ms), due:now+delay*60000};
    }

    function regions(cells, scale, cfg, forms=[]) {
        const range = (a,b) => cells.filter(p=>p.f>=a && p.f<=b);
        const box = (lo,hi) => ({lo,hi,points:range(lo,hi),label:lo+'–'+hi+'프렛'});
        const {move,lo,hi} = cfg;
        if (move === 'fixed') return [box(lo,hi)];
        let zones;
        if (move === 'forms') zones = forms;
        else if (move === 'custom') zones = [box(lo,hi),box(cfg.lo2,cfg.hi2)];
        else if (move === 'octaves') zones = [box(lo,hi),box(lo+12,hi+12)];
        else {
            const width = Math.min(5,hi-lo+1), last = hi-width+1;
            const starts = [];
            for (let f=lo; f<last; f+=3) starts.push(f);
            if (last-starts.at(-1)<2) starts.pop();
            starts.push(last);
            zones = starts.map(f=>box(f,f+width-1));
        }
        return zones.filter(z => {
            const usable = z.points.filter(p=>scale[mod(p.midi-cfg.tonic)]);
            return usable.length>=5 && new Set(usable.map(p=>p.pc)).size>=3;
        });
    }

    function hash(seed,n) {
        let v = Math.imul(seed+n,0x45d9f3b);
        v = Math.imul(v ^ v>>>16,0x45d9f3b);
        return (v ^ v>>>16)>>>0;
    }
    function regionIndex(turn, size, move, seed) {
        if (size<2) return 0;
        if (move==='adjacent') {
            const p = mod(turn,2*(size-1));
            return Math.min(p,2*(size-1)-p);
        }
        if (move==='random') {
            // 두 묶음을 번갈아 선택해 연속 중복 방지
            return (turn%2)+2*(hash(seed,turn)%Math.ceil((size-turn%2)/2));
        }
        return mod(turn,size);
    }

    // 코드가 한 마디에 여럿이면 해당 박자에 실제로 울리는 코드만 참조한다.
    function plan(cfg, zones, step, bar, beat) {
        const zone = zones[regionIndex(Math.floor(bar/cfg.bars),zones.length,cfg.move,cfg.seed)];
        const free = cfg.mode==='move' || (cfg.alternate && bar%2===0);
        const due = cfg.beats==='change' ? beat===step.beat : cfg.beats.includes(String(beat+1));
        if (free || !due) return {zone,free};
        const chord = step.chord;
        let indexes = chord.intervals.map((_,i)=>i).filter(i=>cfg.tones.includes(chord.intervals[i].at(-1)));
        if (cfg.tones==='all') indexes=chord.midi.map((_,i)=>i);
        // 실제로 없는 도수는 만들어 내지 않는다. 해당 박을 쉼으로 안내.
        if (!indexes.length) return {zone,rest:true};
        const order = hash(cfg.seed,bar*4+beat);
        const middle = (zone.lo+zone.hi)/2;
        for(let i=0;i<indexes.length;i++) {
            const k = indexes[(order+i)%indexes.length];
            const points = zone.points.filter(p=>p.pc===mod(chord.midi[k]));
            if (!points.length) continue;
            const distance = p => Math.abs(p.f-middle)+Math.abs(p.s-2)*.75;
            points.sort((a,b)=>distance(a)-distance(b));
            const point = points[cfg.tones.length===1 ? 0 : (order>>>10)%Math.min(points.length,3)];
            return {zone,point,k,chord,role:chord.intervals[k]};
        }
        return {zone,rest:true};
    }
    return {board, deck, choose, review, regions, plan, loc, mod, natural, chromatic};
})();
if (typeof module !== 'undefined') module.exports = TrainerEngine;
