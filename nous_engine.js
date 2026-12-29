(() => {
    const canvas = document.getElementById('nousCanvas');
    const ctx = canvas.getContext('2d');
    const tooltip = document.getElementById('tooltip');
    const panel = document.getElementById('info-panel');
    const searchInput = document.getElementById('node-search');
    const refreshBtn = document.getElementById('btn-refresh');
    const filterPillsEl = document.getElementById('filter-pills');
    const dockerFilterInput = document.getElementById('docker-filter');

    const state = {
        mode: 'topology', // 'topology' | 'constellation'
        filter: 'all',
        query: '',
        width: 0,
        height: 0,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
        camera: { x: 0, y: 0, zoom: 1 },
        targetCamera: { x: 0, y: 0, zoom: 1 },
        dragging: false,
        dragMoved: false,
        dragStart: { x: 0, y: 0 },
        hoverId: null,
        selectedId: null,
        infra: null,
        fleet: null,
        containers: null,
        nodes: [],
        areas: [],
        links: [],
        stars: [],
        lastRefresh: null,
    };

    const STATUS_COLOR = {
        ok: '#34d399',
        warn: '#fbbf24',
        error: '#f87171',
    };

    // Ambient starfield
    function seedStars() {
        state.stars = Array.from({ length: 90 }, () => ({
            x: Math.random(),
            y: Math.random(),
            r: Math.random() * 1.3 + 0.3,
            a: Math.random() * 0.45 + 0.12,
            speed: Math.random() * 0.4 + 0.1,
        }));
    }

    function resize() {
        state.width = window.innerWidth;
        state.height = window.innerHeight;
        state.dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(state.width * state.dpr);
        canvas.height = Math.floor(state.height * state.dpr);
        canvas.style.width = `${state.width}px`;
        canvas.style.height = `${state.height}px`;
        ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
        buildScene();
    }

    function screenToWorld(sx, sy) {
        return {
            x: (sx - state.width / 2) / state.camera.zoom - state.camera.x + state.width / 2,
            y: (sy - state.height / 2) / state.camera.zoom - state.camera.y + state.height / 2,
        };
    }

    function roundRect(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function resetCamera() {
        state.targetCamera = { x: 0, y: 0, zoom: 1 };
    }

    function renderFilterPills() {
        const defs = state.mode === 'topology'
            ? [['all', 'Todo'], ['network', 'Red'], ['cloud', 'Cloud'], ['local', 'LAN'], ['edge', 'Edge']]
            : [['all', 'Todas'], ['ok', 'OK'], ['warn', 'Atención'], ['error', 'Error'], ['no_git', 'Sin git'], ['ports', 'Con puerto']];

        if (!defs.some(([id]) => id === state.filter)) state.filter = 'all';
        filterPillsEl.innerHTML = defs
            .map(([id, label]) => `<button class="pill ${state.filter === id ? 'active' : ''}" data-filter="${id}">${label}</button>`)
            .join('');
    }

    function buildTopologyScene() {
        const infra = state.infra;
        if (!infra) return;

        const w = state.width;
        const h = state.height;
        const levelY = {
            0: h * 0.22,
            1: h * 0.40,
            2: h * 0.60,
            3: h * 0.79,
        };

        const nodeW = Math.max(146, Math.min(188, Math.floor((w - 140) / 4) - 24));
        const nodeH = 54;
        const nodes = [];

        const levels = [0, 1, 2, 3];
        levels.forEach((lvl) => {
            const group = infra.nodes.filter((n) => n.level === lvl);
            const span = Math.min(w - 100, Math.max(360, group.length * (nodeW + 46)));
            const startX = (w - span) / 2;
            group.forEach((n, idx) => {
                const x = group.length === 1 ? w / 2 : startX + (span / (group.length - 1)) * idx;
                const y = levelY[lvl];
                nodes.push({
                    ...n,
                    kind: 'infra',
                    x,
                    y,
                    w: nodeW,
                    h: nodeH,
                    shape: 'card',
                    color: infra.categories[n.type] || '#22d3ee',
                });
            });
        });

        const links = [];
        nodes.forEach((n) => {
            if (!n.parent) return;
            const p = nodes.find((x) => x.id === n.parent);
            if (p) links.push({ from: p, to: n, color: n.color });
        });

        const areas = infra.areas
            .map((a) => {
                const members = nodes.filter((n) => n.area === a.id);
                if (!members.length) return null;
                const minX = Math.min(...members.map((m) => m.x - m.w / 2)) - 26;
                const maxX = Math.max(...members.map((m) => m.x + m.w / 2)) + 26;
                const minY = Math.min(...members.map((m) => m.y - m.h / 2)) - 34;
                const maxY = Math.max(...members.map((m) => m.y + m.h / 2)) + 20;
                return { ...a, x: minX, y: minY, w: maxX - minX, h: maxY - minY };
            })
            .filter(Boolean);

        state.nodes = nodes;
        state.links = links;
        state.areas = areas;
    }

    function buildConstellationScene() {
        const w = state.width;
        const h = state.height;
        const cx = w / 2;
        const cy = h * 0.53;
        const services = (state.fleet && state.fleet.services) || [];

        const core = {
            id: 'm2_core',
            label: 'NEXO M2',
            subtitle: `${services.length} servicios`,
            kind: 'infra',
            hasDocker: true,
            hasFleet: true,
            ip: '192.168.1.75',
            area: 'local_cable',
            role: 'Núcleo Docker · Flota *.deft.work',
            type: 'local',
            x: cx,
            y: cy,
            r: 44,
            shape: 'core',
            color: '#22d3ee',
        };

        const nodes = [core];
        const links = [];

        const inner = services.filter((s) => s.docker && s.docker.ports && s.docker.ports.length);
        const outer = services.filter((s) => !(s.docker && s.docker.ports && s.docker.ports.length));

        const baseR = Math.min(w, h) * 0.25;
        const ring1 = Math.max(125, Math.min(200, baseR));
        const ring2 = Math.max(220, Math.min(340, baseR * 1.56));

        const placeRing = (list, radius, phase) => {
            list.forEach((svc, idx) => {
                const angle = phase + (Math.PI * 2 * idx) / Math.max(1, list.length);
                const x = cx + Math.cos(angle) * radius;
                const y = cy + Math.sin(angle) * radius;
                const statusColor = STATUS_COLOR[svc.status] || '#34d399';
                const node = {
                    id: `svc:${svc.name}`,
                    label: svc.name.replace('.deft.work', ''),
                    fullName: svc.name,
                    subtitle: svc.docker.ports.length ? `:${svc.docker.ports[0]}` : (svc.stack[0] || 'web'),
                    kind: 'service',
                    service: svc,
                    x,
                    y,
                    r: svc.status === 'ok' ? 13 : 16,
                    shape: 'orb',
                    color: statusColor,
                    ring: radius,
                };
                nodes.push(node);
                links.push({ from: core, to: node, color: statusColor });
            });
        };

        placeRing(inner, ring1, -Math.PI / 2);
        placeRing(outer, ring2, -Math.PI / 2 + 0.22);

        state.nodes = nodes;
        state.links = links;
        state.areas = [
            { kind: 'orbit', cx, cy, r: ring1, label: 'SERVICIOS CON PUERTO' },
            { kind: 'orbit', cx, cy, r: ring2, label: 'ESTÁTICOS & OTROS' },
        ];
    }

    function buildScene() {
        renderFilterPills();
        if (state.mode === 'topology') buildTopologyScene();
        else buildConstellationScene();
        updateMiniTelemetry();
    }

    function nodeMatches(node) {
        if (node.shape === 'core') return true;
        const f = state.filter;
        if (f !== 'all') {
            if (state.mode === 'topology') {
                if (node.type !== f) return false;
            } else if (node.kind === 'service') {
                const s = node.service;
                if (f === 'ok' && s.status !== 'ok') return false;
                if (f === 'warn' && s.status !== 'warn') return false;
                if (f === 'error' && s.status !== 'error') return false;
                if (f === 'no_git' && s.git.has_git) return false;
                if (f === 'ports' && !(s.docker.ports && s.docker.ports.length)) return false;
            }
        }
        const q = state.query.trim().toLowerCase();
        if (!q) return true;
        const hay = [
            node.label,
            node.fullName || '',
            node.subtitle || '',
            node.ip || '',
            node.role || '',
            ...(node.service ? node.service.stack : []),
        ].join(' ').toLowerCase();
        return hay.includes(q);
    }

    function hitTest(wx, wy) {
        for (let i = state.nodes.length - 1; i >= 0; i--) {
            const n = state.nodes[i];
            if (n.shape === 'card') {
                if (Math.abs(wx - n.x) <= n.w / 2 && Math.abs(wy - n.y) <= n.h / 2) return n;
            } else {
                const dx = wx - n.x;
                const dy = wy - n.y;
                if (dx * dx + dy * dy <= (n.r + 10) * (n.r + 10)) return n;
            }
        }
        return null;
    }

    function drawBackground(ts) {
        // Subtle architectural grid
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
        ctx.lineWidth = 1;
        const step = 48;
        for (let x = 0; x < state.width; x += step) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, state.height);
            ctx.stroke();
        }
        for (let y = 0; y < state.height; y += step) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(state.width, y);
            ctx.stroke();
        }

        // Gentle stars
        state.stars.forEach((s) => {
            const twinkle = 0.7 + 0.3 * Math.sin(ts * 0.0012 * s.speed + s.x * 30);
            ctx.fillStyle = `rgba(226, 232, 240, ${s.a * twinkle})`;
            ctx.beginPath();
            ctx.arc(s.x * state.width, s.y * state.height, s.r, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();
    }

    function drawLink(link, ts) {
        const a = link.from;
        const b = link.to;
        const dim = !nodeMatches(a) || !nodeMatches(b);
        const active = state.hoverId === a.id || state.hoverId === b.id || state.selectedId === a.id || state.selectedId === b.id;

        ctx.save();
        ctx.globalAlpha = dim ? 0.14 : active ? 0.95 : 0.42;

        ctx.beginPath();
        if (state.mode === 'topology') {
            const midY = (a.y + b.y) / 2;
            ctx.moveTo(a.x, a.y + (a.h || 0) / 2 - 4);
            ctx.bezierCurveTo(a.x, midY, b.x, midY, b.x, b.y - (b.h || 0) / 2 + 4);
        } else {
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
        }
        ctx.strokeStyle = active ? link.color : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = active ? 2 : 1.1;
        ctx.stroke();

        // Data pulse particle
        if (!dim) {
            const phase = (ts * (active ? 0.00055 : 0.00028) + ((b.x + b.y) % 100) * 0.01) % 1;
            let px, py;
            if (state.mode === 'topology') {
                const y0 = a.y + (a.h || 0) / 2 - 4;
                const y3 = b.y - (b.h || 0) / 2 + 4;
                const cy = (a.y + b.y) / 2;
                const inv = 1 - phase;
                px = inv * inv * inv * a.x + 3 * inv * inv * phase * a.x + 3 * inv * phase * phase * b.x + phase * phase * phase * b.x;
                py = inv * inv * inv * y0 + 3 * inv * inv * phase * cy + 3 * inv * phase * phase * cy + phase * phase * phase * y3;
            } else {
                px = a.x + (b.x - a.x) * phase;
                py = a.y + (b.y - a.y) * phase;
            }
            ctx.fillStyle = link.color;
            ctx.shadowColor = link.color;
            ctx.shadowBlur = active ? 12 : 6;
            ctx.beginPath();
            ctx.arc(px, py, active ? 3 : 2.1, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    function drawCardNode(n) {
        const matched = nodeMatches(n);
        const hovered = state.hoverId === n.id;
        const selected = state.selectedId === n.id;

        ctx.save();
        ctx.globalAlpha = matched ? 1 : 0.22;

        if (hovered || selected) {
            ctx.shadowColor = n.color;
            ctx.shadowBlur = 26;
        } else {
            ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
            ctx.shadowBlur = 16;
        }

        const x = n.x - n.w / 2;
        const y = n.y - n.h / 2;
        roundRect(x, y, n.w, n.h, 12);
        const grad = ctx.createLinearGradient(x, y, x, y + n.h);
        grad.addColorStop(0, hovered || selected ? 'rgba(26, 38, 66, 0.98)' : 'rgba(14, 21, 38, 0.94)');
        grad.addColorStop(1, 'rgba(9, 14, 26, 0.96)');
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.lineWidth = selected ? 2.2 : hovered ? 1.8 : 1.15;
        ctx.strokeStyle = hovered || selected ? n.color : 'rgba(148, 163, 184, 0.28)';
        ctx.stroke();

        // Colored accent bar
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(x + 16, n.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.shadowColor = n.color;
        ctx.shadowBlur = 10;
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 12px "Outfit", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(n.label, x + 30, n.y - 7);

        let sub = n.subtitle || n.ip || '';
        if (n.hasDocker && Array.isArray(state.containers)) {
            const up = state.containers.filter((c) => (c.status || '').toLowerCase().includes('up') || (c.status || '').toLowerCase() === 'running').length;
            sub = `${up} cont. activos`;
        } else if (n.id === 'uwas' && state.fleet && state.fleet.summary) {
            sub = `${state.fleet.summary.ok}/${state.fleet.summary.total} OK`;
        }

        ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
        ctx.font = '400 10.5px "JetBrains Mono", monospace';
        ctx.fillText(sub, x + 30, n.y + 10);

        ctx.restore();
    }

    function drawCoreNode(n, ts) {
        const pulse = 1 + 0.04 * Math.sin(ts * 0.002);
        ctx.save();

        // Outer glowing halo
        const grad = ctx.createRadialGradient(n.x, n.y, n.r * 0.3, n.x, n.y, n.r * 2.1);
        grad.addColorStop(0, 'rgba(34, 211, 238, 0.32)');
        grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r * 2.1 * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Rotating brass ring
        ctx.strokeStyle = 'rgba(212, 175, 55, 0.5)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 10, ts * 0.00025, ts * 0.00025 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Core circle
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = '#0c1528';
        ctx.fill();
        ctx.lineWidth = state.selectedId === n.id || state.hoverId === n.id ? 2.8 : 1.8;
        ctx.strokeStyle = n.color;
        ctx.stroke();

        ctx.fillStyle = '#fff';
        ctx.font = '700 12px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(n.label, n.x, n.y - 6);
        ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
        ctx.font = '400 10px "JetBrains Mono", monospace';
        ctx.fillText(n.subtitle, n.x, n.y + 10);

        ctx.restore();
    }

    function drawOrbNode(n) {
        const matched = nodeMatches(n);
        const hovered = state.hoverId === n.id;
        const selected = state.selectedId === n.id;
        const r = hovered || selected ? n.r + 3 : n.r;

        ctx.save();
        ctx.globalAlpha = matched ? 1 : 0.16;

        ctx.shadowColor = n.color;
        ctx.shadowBlur = hovered || selected ? 24 : 12;

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(11, 17, 32, 0.96)';
        ctx.fill();
        ctx.lineWidth = hovered || selected ? 2.4 : 1.8;
        ctx.strokeStyle = n.color;
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.fill();

        // Label
        ctx.fillStyle = hovered || selected ? '#ffffff' : 'rgba(241, 245, 249, 0.88)';
        ctx.font = `${hovered || selected ? 600 : 500} 11px "Outfit", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(n.label, n.x, n.y + r + 5);

        ctx.restore();
    }

    function animate(ts = 0) {
        // Smooth camera interpolation
        state.camera.x += (state.targetCamera.x - state.camera.x) * 0.14;
        state.camera.y += (state.targetCamera.y - state.camera.y) * 0.14;
        state.camera.zoom += (state.targetCamera.zoom - state.camera.zoom) * 0.14;

        ctx.clearRect(0, 0, state.width, state.height);
        drawBackground(ts);

        ctx.save();
        ctx.translate(state.width / 2, state.height / 2);
        ctx.scale(state.camera.zoom, state.camera.zoom);
        ctx.translate(state.camera.x - state.width / 2, state.camera.y - state.height / 2);

        // Areas or orbital rings
        state.areas.forEach((a) => {
            ctx.save();
            if (a.kind === 'orbit') {
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
                ctx.setLineDash([5, 9]);
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.arc(a.cx, a.cy, a.r, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
                ctx.font = '600 9.5px "Outfit", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(a.label, a.cx, a.cy - a.r - 12);
            } else {
                roundRect(a.x, a.y, a.w, a.h, 20);
                ctx.fillStyle = a.color;
                ctx.fill();
                ctx.strokeStyle = a.border || 'rgba(148, 163, 184, 0.18)';
                ctx.setLineDash([7, 7]);
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = 'rgba(226, 232, 240, 0.48)';
                ctx.font = '600 10px "Outfit", sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(a.label, a.x + 16, a.y + 18);
            }
            ctx.restore();
        });

        state.links.forEach((l) => drawLink(l, ts));
        state.nodes.forEach((n) => {
            if (n.shape === 'card') drawCardNode(n);
            else if (n.shape === 'core') drawCoreNode(n, ts);
            else drawOrbNode(n);
        });

        ctx.restore();
        requestAnimationFrame(animate);
    }

    function updateMiniTelemetry() {
        const nodesEl = document.getElementById('tel-nodes');
        const dockerEl = document.getElementById('tel-docker');
        const timeEl = document.getElementById('tel-time');
        const pillText = document.getElementById('fleet-pill-text');
        const dot = document.getElementById('fleet-dot');

        if (nodesEl) nodesEl.textContent = state.nodes.length || '—';
        if (dockerEl) {
            if (Array.isArray(state.containers)) {
                const up = state.containers.filter((c) => {
                    const s = (c.status || c.State || '').toLowerCase();
                    return s.includes('up') || s === 'running';
                }).length;
                dockerEl.textContent = `${up}/${state.containers.length}`;
            } else {
                dockerEl.textContent = '—';
            }
        }
        if (timeEl && state.lastRefresh) {
            timeEl.textContent = state.lastRefresh.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
        }
        if (pillText && state.fleet && state.fleet.summary) {
            const s = state.fleet.summary;
            pillText.textContent = `Flota ${s.ok}/${s.total}`;
            dot.classList.remove('warn', 'error');
            if (s.error > 0) dot.classList.add('error');
            else if (s.warn > 0) dot.classList.add('warn');
        }
    }

    function makeDetailRow(k, v, copyable = false) {
        const row = document.createElement('div');
        row.className = 'detail-row';
        const ke = document.createElement('span');
        ke.className = 'k';
        ke.textContent = k;
        const ve = document.createElement('span');
        ve.className = 'v';
        ve.textContent = v;
        if (copyable && v && v !== '---') {
            const btn = document.createElement('button');
            btn.className = 'copy-btn';
            btn.textContent = 'copiar';
            btn.addEventListener('click', () => {
                navigator.clipboard?.writeText(v);
                btn.textContent = 'ok';
                setTimeout(() => (btn.textContent = 'copiar'), 1200);
            });
            ve.appendChild(btn);
        }
        row.appendChild(ke);
        row.appendChild(ve);
        return row;
    }

    function renderContainerList() {
        const listEl = document.getElementById('container-list');
        const countEl = document.getElementById('docker-count');
        const q = (dockerFilterInput.value || '').trim().toLowerCase();
        const items = (state.containers || []).filter((c) => (c.name || '').toLowerCase().includes(q));
        if (countEl) countEl.textContent = `${items.length} / ${(state.containers || []).length}`;
        listEl.innerHTML = '';
        if (!items.length) {
            listEl.innerHTML = '<li><span class="cname">Sin coincidencias</span></li>';
            return;
        }
        items.forEach((c) => {
            const li = document.createElement('li');
            const name = document.createElement('span');
            name.className = 'cname';
            name.textContent = c.name || c.Names || '---';
            const st = document.createElement('span');
            const raw = (c.status || c.State || 'unknown').toLowerCase();
            st.textContent = raw;
            st.className = raw.includes('up') || raw === 'running' ? 'status-running' : 'status-stopped';
            li.appendChild(name);
            li.appendChild(st);
            listEl.appendChild(li);
        });
    }

    function showInspector(node) {
        state.selectedId = node.id;
        const catEl = document.getElementById('node-category');
        const nameEl = document.getElementById('node-name');
        const detailsEl = document.getElementById('node-details');
        const fleetSec = document.getElementById('fleet-section');
        const dockerSec = document.getElementById('docker-section');

        detailsEl.innerHTML = '';
        fleetSec.classList.add('hidden');
        dockerSec.classList.add('hidden');

        if (node.kind === 'service') {
            const svc = node.service;
            catEl.textContent = `SERVICIO · ${svc.status.toUpperCase()}`;
            nameEl.textContent = svc.name;

            const grid = document.createElement('div');
            grid.className = 'detail-grid';
            grid.appendChild(makeDetailRow('Estado', svc.status === 'ok' ? 'OK' : svc.status === 'warn' ? 'Atención' : 'Error'));
            if (svc.docker.ports.length) {
                grid.appendChild(makeDetailRow('Puerto', `:${svc.docker.ports.join(', :')}`, true));
            }
            if (svc.git.has_git) {
                let g = svc.git.branch;
                if (svc.git.ahead) g += ` ↑${svc.git.ahead}`;
                if (svc.git.behind) g += ` ↓${svc.git.behind}`;
                if (svc.git.dirty_count) g += ` *${svc.git.dirty_count}`;
                grid.appendChild(makeDetailRow('Git', g));
                if (svc.git.last_date) grid.appendChild(makeDetailRow('Último commit', `${svc.git.last_date} · ${svc.git.last_hash}`));
            } else {
                grid.appendChild(makeDetailRow('Git', 'Sin repositorio'));
            }
            detailsEl.appendChild(grid);

            if (svc.git.last_message) {
                const p = document.createElement('p');
                p.className = 'detail-desc';
                p.textContent = svc.git.last_message;
                detailsEl.appendChild(p);
            }

            if (svc.stack && svc.stack.length) {
                const cr = document.createElement('div');
                cr.className = 'chip-row';
                svc.stack.forEach((st) => {
                    const c = document.createElement('span');
                    c.className = 'chip';
                    c.textContent = st;
                    cr.appendChild(c);
                });
                detailsEl.appendChild(cr);
            }

            if (svc.issues && svc.issues.length) {
                const ul = document.createElement('ul');
                ul.className = 'compact-list';
                ul.style.marginTop = '12px';
                svc.issues.forEach((iss) => {
                    const li = document.createElement('li');
                    const span = document.createElement('span');
                    span.textContent = iss.text;
                    span.className = iss.level === 'error' ? 'status-stopped' : iss.level === 'warn' ? 'status-warn' : '';
                    li.appendChild(span);
                    ul.appendChild(li);
                });
                detailsEl.appendChild(ul);
            }

            const link = document.createElement('a');
            link.className = 'panel-cta';
            link.href = svc.url;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = `Abrir ${svc.name} ↗`;
            detailsEl.appendChild(link);
        } else {
            catEl.textContent = `${(node.area || 'infra').toUpperCase().replace('_', ' ')} · ${(node.type || 'node').toUpperCase()}`;
            nameEl.textContent = node.label;

            const grid = document.createElement('div');
            grid.className = 'detail-grid';
            grid.appendChild(makeDetailRow('ID Nodo', node.id));
            grid.appendChild(makeDetailRow('IP', node.ip || '---', Boolean(node.ip)));
            if (node.subtitle) grid.appendChild(makeDetailRow('Tipo', node.subtitle));
            detailsEl.appendChild(grid);

            if (node.role) {
                const p = document.createElement('p');
                p.className = 'detail-desc';
                p.textContent = node.role;
                detailsEl.appendChild(p);
            }

            if (node.hasFleet && state.fleet && state.fleet.summary) {
                fleetSec.classList.remove('hidden');
                const s = state.fleet.summary;
                document.getElementById('fleet-bars').innerHTML = `
                    <div class="fbar ok"><strong>${s.ok}</strong><span>OK</span></div>
                    <div class="fbar warn"><strong>${s.warn}</strong><span>Aviso</span></div>
                    <div class="fbar err"><strong>${s.error}</strong><span>Error</span></div>
                `;
                const hi = document.getElementById('fleet-highlights');
                hi.innerHTML = '';
                const flagged = state.fleet.services.filter((x) => x.status !== 'ok').slice(0, 5);
                if (!flagged.length) {
                    hi.innerHTML = '<li><span class="cname">Toda la flota sin alertas</span><span class="status-running">OK</span></li>';
                } else {
                    flagged.forEach((f) => {
                        const li = document.createElement('li');
                        const a = document.createElement('span');
                        a.className = 'cname';
                        a.textContent = f.name;
                        const b = document.createElement('span');
                        b.className = f.status === 'error' ? 'status-stopped' : 'status-warn';
                        b.textContent = f.issues[0]?.text || f.status;
                        li.appendChild(a);
                        li.appendChild(b);
                        hi.appendChild(li);
                    });
                }
            }

            if (node.hasDocker) {
                dockerSec.classList.remove('hidden');
                if (Array.isArray(state.containers)) {
                    renderContainerList();
                } else {
                    document.getElementById('container-list').innerHTML = '<li><span class="status-warn">Telemetría Docker no disponible</span></li>';
                }
            }
        }

        panel.classList.remove('hidden');
    }

    async function fetchTelemetry() {
        refreshBtn.classList.add('spinning');
        try {
            const [fleetResp, dockerResp] = await Promise.allSettled([
                fetch('/api/status?live=0'),
                fetch('/api/docker'),
            ]);
            if (fleetResp.status === 'fulfilled' && fleetResp.value.ok) {
                state.fleet = await fleetResp.value.json();
            }
            if (dockerResp.status === 'fulfilled' && dockerResp.value.ok) {
                const raw = await dockerResp.value.json();
                state.containers = Array.isArray(raw) ? raw : (raw.containers || []);
            }
            state.lastRefresh = new Date();
            if (state.mode === 'constellation') buildConstellationScene();
            updateMiniTelemetry();
            if (state.selectedId) {
                const n = state.nodes.find((x) => x.id === state.selectedId);
                if (n) showInspector(n);
            }
        } finally {
            setTimeout(() => refreshBtn.classList.remove('spinning'), 350);
        }
    }

    // Pointer interactions (pan + click + tooltip)
    canvas.addEventListener('pointerdown', (e) => {
        state.dragging = true;
        state.dragMoved = false;
        state.dragStart = { x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
        if (state.dragging) {
            const dx = e.clientX - state.dragStart.x;
            const dy = e.clientY - state.dragStart.y;
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) state.dragMoved = true;
            state.targetCamera.x += dx / state.camera.zoom;
            state.targetCamera.y += dy / state.camera.zoom;
            state.camera.x = state.targetCamera.x;
            state.camera.y = state.targetCamera.y;
            state.dragStart = { x: e.clientX, y: e.clientY };
            tooltip.classList.add('hidden');
            canvas.style.cursor = 'grabbing';
            return;
        }
        const world = screenToWorld(e.clientX, e.clientY);
        const found = hitTest(world.x, world.y);
        state.hoverId = found ? found.id : null;
        canvas.style.cursor = found ? 'pointer' : 'grab';
        if (found) {
            tooltip.innerHTML = `<div class="tt-title">${found.fullName || found.label}</div><div class="tt-sub">${found.subtitle || found.ip || ''}</div>`;
            tooltip.style.left = `${Math.min(e.clientX + 16, window.innerWidth - 270)}px`;
            tooltip.style.top = `${Math.min(e.clientY + 14, window.innerHeight - 70)}px`;
            tooltip.classList.remove('hidden');
        } else {
            tooltip.classList.add('hidden');
        }
    });

    canvas.addEventListener('pointerup', (e) => {
        const wasDrag = state.dragMoved;
        state.dragging = false;
        canvas.releasePointerCapture(e.pointerId);
        if (!wasDrag) {
            const world = screenToWorld(e.clientX, e.clientY);
            const found = hitTest(world.x, world.y);
            if (found) showInspector(found);
            else {
                state.selectedId = null;
                panel.classList.add('hidden');
            }
        }
    });

    canvas.addEventListener('pointerleave', () => {
        state.hoverId = null;
        tooltip.classList.add('hidden');
    });

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        state.targetCamera.zoom = Math.max(0.55, Math.min(2.4, state.targetCamera.zoom * factor));
    }, { passive: false });

    canvas.addEventListener('dblclick', resetCamera);

    // UI events
    document.querySelectorAll('.mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            state.mode = btn.dataset.mode;
            state.selectedId = null;
            panel.classList.add('hidden');
            resetCamera();
            buildScene();
        });
    });

    document.getElementById('btn-jump-constellation').addEventListener('click', () => {
        document.querySelector('.mode-btn[data-mode="constellation"]').click();
    });

    filterPillsEl.addEventListener('click', (e) => {
        const pill = e.target.closest('.pill');
        if (!pill) return;
        state.filter = pill.dataset.filter;
        filterPillsEl.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
    });

    searchInput.addEventListener('input', () => {
        state.query = searchInput.value;
    });

    dockerFilterInput.addEventListener('input', renderContainerList);
    refreshBtn.addEventListener('click', fetchTelemetry);
    document.getElementById('close-panel').addEventListener('click', () => {
        state.selectedId = null;
        panel.classList.add('hidden');
    });
    document.getElementById('btn-zoom-in').addEventListener('click', () => {
        state.targetCamera.zoom = Math.min(2.4, state.targetCamera.zoom * 1.2);
    });
    document.getElementById('btn-zoom-out').addEventListener('click', () => {
        state.targetCamera.zoom = Math.max(0.55, state.targetCamera.zoom * 0.82);
    });
    document.getElementById('btn-reset').addEventListener('click', resetCamera);

    window.addEventListener('keydown', (e) => {
        if (document.activeElement.tagName === 'INPUT') {
            if (e.key === 'Escape') document.activeElement.blur();
            return;
        }
        if (e.key === '/') {
            e.preventDefault();
            searchInput.focus();
        } else if (e.key === '1') {
            document.querySelector('.mode-btn[data-mode="topology"]').click();
        } else if (e.key === '2') {
            document.querySelector('.mode-btn[data-mode="constellation"]').click();
        } else if (e.key.toLowerCase() === 'r') {
            resetCamera();
        } else if (e.key === 'Escape') {
            state.selectedId = null;
            panel.classList.add('hidden');
        }
    });

    window.addEventListener('resize', resize);

    async function init() {
        seedStars();
        try {
            const resp = await fetch('infrastructure.json?t=' + Date.now());
            state.infra = await resp.json();
        } catch (err) {
            console.error('Error cargando infrastructure.json:', err);
        }
        resize();
        requestAnimationFrame(animate);
        fetchTelemetry();
        setInterval(fetchTelemetry, 45000);
    }

    init();
})();
