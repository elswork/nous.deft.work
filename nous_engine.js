const canvas = document.getElementById('nousCanvas');
const ctx = canvas.getContext('2d');
let width, height;
let nodes = [];
let areas = [];
let infraData = null;

function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    if (infraData) setupLayout();
}

window.addEventListener('resize', resize);

canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let found = false;
    nodes.forEach(node => {
        if (Math.abs(x - node.x) < node.width/2 && Math.abs(y - node.y) < node.height/2) {
            showNodeDetails(node);
            found = true;
        }
    });
    if (!found) document.getElementById('info-panel').classList.add('hidden');
});

document.getElementById('close-panel').addEventListener('click', () => {
    document.getElementById('info-panel').classList.add('hidden');
});

class InfraNode {
    constructor(data, x, y, color) {
        Object.assign(this, data);
        this.x = x;
        this.y = y;
        this.color = color;
        this.width = 160;
        this.height = 45;
    }

    draw() {
        ctx.save();
        ctx.shadowBlur = 15;
        ctx.shadowColor = 'rgba(0,0,0,0.4)';
        
        ctx.beginPath();
        this.roundRect(this.x - this.width/2, this.y - this.height/2, this.width, this.height, 10);
        ctx.fillStyle = 'rgba(15, 20, 35, 0.95)';
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(this.x - this.width/2 + 15, this.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px "Outfit", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.label, this.x - this.width/2 + 30, this.y);

        if (this.hasDocker) {
            ctx.font = '18px sans-serif';
            ctx.fillText('🐋', this.x + this.width/2 - 30, this.y);
        }
        ctx.restore();
    }

    roundRect(x, y, w, h, r) {
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }
}

async function init() {
    try {
        const response = await fetch('infrastructure.json?t=' + Date.now());
        infraData = await response.json();
        resize();
        requestAnimationFrame(animate);
    } catch (e) {
        console.error('Error:', e);
    }
}

function setupLayout() {
    nodes = [];
    areas = [];
    
    const levelMap = {
        0: height * 0.15,
        1: height * 0.35,
        2: height * 0.60,
        3: height * 0.85
    };

    infraData.nodes.forEach(n => {
        const levelNodes = infraData.nodes.filter(node => node.level === n.level);
        const index = levelNodes.indexOf(n);
        const x = (width / (levelNodes.length + 1)) * (index + 1);
        const y = levelMap[n.level];
        nodes.push(new InfraNode(n, x, y, infraData.categories[n.type]));
    });

    infraData.areas.forEach(area => {
        const areaNodes = nodes.filter(n => n.area === area.id);
        if (areaNodes.length > 0) {
            const minX = Math.min(...areaNodes.map(n => n.x - n.width/2)) - 40;
            const maxX = Math.max(...areaNodes.map(n => n.x + n.width/2)) + 40;
            const minY = Math.min(...areaNodes.map(n => n.y - n.height/2)) - 40;
            const maxY = Math.max(...areaNodes.map(n => n.y + n.height/2)) + 40;
            areas.push({ ...area, x: minX, y: minY, w: maxX - minX, h: maxY - minY });
        }
    });
}

function animate() {
    ctx.clearRect(0, 0, width, height);

    // DIBUJAR ÁREAS PRIMERO (FONDO)
    areas.forEach(a => {
        ctx.save();
        ctx.beginPath();
        this.drawRoundedRect(ctx, a.x, a.y, a.w, a.h, 20);
        ctx.fillStyle = a.color || 'rgba(255, 255, 255, 0.05)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.setLineDash([10, 5]);
        ctx.fill();
        ctx.stroke();
        
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.font = 'bold 12px "Outfit", sans-serif';
        ctx.fillText(a.label, a.x + 20, a.y + 25);
        ctx.restore();
    });

    // DIBUJAR CONEXIONES
    nodes.forEach(node => {
        if (node.parent) {
            const p = nodes.find(n => n.id === node.parent);
            if (p) {
                ctx.beginPath();
                ctx.moveTo(node.x, node.y);
                ctx.lineTo(p.x, p.y);
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        }
    });

    // DIBUJAR NODOS
    nodes.forEach(node => node.draw());
    requestAnimationFrame(animate);
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

async function showNodeDetails(node) {
    const panel = document.getElementById('info-panel');
    const nameEl = document.getElementById('node-name');
    const detailsEl = document.getElementById('node-details');
    const dockerSec = document.getElementById('docker-section');
    const containerList = document.getElementById('container-list');

    nameEl.innerText = node.label;
    detailsEl.innerHTML = `
        <p><strong>ID NODE:</strong> <span style="color:#00d2ff">${node.id}</span></p>
        <p><strong>SITIO:</strong> ${node.area.toUpperCase()}</p>
        <p><strong>IP LOCAL:</strong> ${node.ip || '---'}</p>
        <p><strong>ROL:</strong> ${node.role || 'Inactivo'}</p>
    `;

    panel.classList.remove('hidden');
    if (node.hasDocker) {
        dockerSec.classList.remove('hidden');
        containerList.innerHTML = '<li>Sincronizando...</li>';
        try {
            const resp = await fetch('http://192.168.1.75:5051/docker/containers');
            const data = await resp.json();
            containerList.innerHTML = '';
            data.forEach(c => {
                const li = document.createElement('li');
                li.innerHTML = `<span>${c.name}</span> <span class="status-${c.status}">${c.status}</span>`;
                containerList.appendChild(li);
            });
        } catch (e) {
            containerList.innerHTML = '<li>Nodos fuera de alcance</li>';
        }
    } else {
        dockerSec.classList.add('hidden');
    }
}

init();
