const FIELD_SHEETS = {
    walk: 'karakter/yvette_jalan.png',
    atk: 'karakter/yvette_attack.webp'
};
// ============================================================================
// PADANG BARAT (map anyar) + PORTAL + SPRITE JALAN/SERANG
// ============================================================================
const FIELD_X = -220;                       // pusat padang (adoh soko kota)
const CITY_PORTAL = { x: -29.9, z: -0.4 };  // neng njero gerbang
const FIELD_PORTAL = { x: FIELD_X + 33, z: 0 };
const PW = 5.2, PH = 1.95;                  // podo persis karo sprite neng kota
let inField = false, fieldGroup = null, fieldColliders = [], cityColliders = null, cityObjects = [];
let cityPortal, fieldPortal, portalCooldown = 0, fieldSprite, fieldShadow, atkTime = 0, atkHit = false, hurtCooldown = 0;
let enemies = [];
const fieldTex = {};

function loadFieldSprites() {
    Object.keys(FIELD_SHEETS).forEach((key) => {
        const t = new THREE.TextureLoader().load(FIELD_SHEETS[key], undefined, undefined, () => showToast('⚠️ ' + FIELD_SHEETS[key] + ' ora ketemu'));
        t.encoding = THREE.sRGBEncoding;
        t.repeat.set(1 / 4, 1 / 8);
        t.offset.set(0, 7 / 8);
        t.magFilter = THREE.LinearFilter;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        fieldTex[key] = t;
    });
}

function makePortal(label) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.2, 10, 32), new THREE.MeshLambertMaterial({ color: 0x8a7a68, emissive: 0x0f5560 }));
    ring.position.y = 1.75;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.34, 32), new THREE.MeshBasicMaterial({ color: 0x45f0e0, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    disc.position.y = 1.75;
    const swirl = new THREE.Mesh(new THREE.RingGeometry(0.45, 1.05, 24, 1, 0, Math.PI * 1.4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    swirl.position.y = 1.75;
    const sign = makeCoordLabel(label, 4, 1);
    sign.position.y = 4;
    g.add(ring, disc, swirl, sign);
    g.userData = { swirl, disc };
    return g;
}

function buildField() {
    fieldGroup = new THREE.Group();
    const lin = (h) => new THREE.Color(h).convertSRGBToLinear();
    const mat = (h, o) => new THREE.MeshLambertMaterial(Object.assign({ color: lin(h), flatShading: true }, o));
    let seed = 7;
    const R = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
    const dummy = new THREE.Object3D();
    const inst = (geo, material, list, shadow) => {
        const m = new THREE.InstancedMesh(geo, material, list.length);
        list.forEach((p, i) => {
            dummy.position.set(p[0], p[1], p[2]);
            dummy.scale.set(p[3], p[4], p[5]);
            dummy.rotation.set(0, p[6] || 0, 0);
            dummy.updateMatrix();
            m.setMatrixAt(i, dummy.matrix);
            if (p[7] !== undefined) m.setColorAt(i, lin(p[7]));
        });
        m.castShadow = !!shadow;
        m.receiveShadow = true;
        m.frustumCulled = false;
        fieldGroup.add(m);
        return m;
    };
    const block = (x1, z1, x2, z2) => fieldColliders.push({ minX: x1, maxX: x2, minZ: z1, maxZ: z2, t: 1 });

    // Tanah rumput terang + bercak warna
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#b4d24e'; x.fillRect(0, 0, 512, 512);
    ['#a8c946', '#bfda5a', '#c9df66', '#9fc042'].forEach((col) => {
        x.fillStyle = col;
        for (let i = 0; i < 26; i++) { x.beginPath(); x.ellipse(R(0, 512), R(0, 512), R(10, 46), R(6, 24), R(0, 3), 0, 7); x.fill(); }
    });
    x.lineWidth = 2;
    for (let i = 0; i < 1400; i++) { x.strokeStyle = i % 2 ? '#93b83c' : '#d3e875'; const px = R(0, 512), py = R(0, 512); x.beginPath(); x.moveTo(px, py); x.lineTo(px + R(-3, 3), py - R(4, 9)); x.stroke(); }
    const gt = new THREE.CanvasTexture(c);
    gt.encoding = THREE.sRGBEncoding;
    gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
    gt.repeat.set(7, 6);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(170, 140), new THREE.MeshLambertMaterial({ map: gt }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(FIELD_X, -0.02, 0);
    ground.receiveShadow = true;
    fieldGroup.add(ground);

    // Laut toska di utara + buih
    const flat = (w, d, color, px, py, pz) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color));
        m.rotation.x = -Math.PI / 2; m.position.set(px, py, pz); m.receiveShadow = true; fieldGroup.add(m);
    };
    flat(170, 40, 0x1fb4d8, FIELD_X, 0.02, -46);
    const foam = [];
    for (let px = -42; px <= 42; px += 1.4) foam.push([FIELD_X + px, 0.04, -26 + R(-0.5, 0.5), R(0.6, 1.3), 0.06, R(0.3, 0.7), R(0, 3)]);
    inst(new THREE.IcosahedronGeometry(1, 1), mat(0xe9fbff), foam);

    // Tebing tanah rendah (kaya neng video)
    const walls = [[-20, -13, 9, -0.1], [-12, -11, 8, 0.7], [8, -14, 10, 0.2], [20, -9, 9, -0.8], [-24, 8, 8, 0.9], [14, 12, 11, -0.3]];
    const dirt = [], cap = [];
    walls.forEach(([wx, wz, len, ang]) => {
        for (let s = -len / 2; s <= len / 2; s += 0.9) {
            const px = FIELD_X + wx + Math.cos(ang) * s, pz = wz - Math.sin(ang) * s, h = R(0.7, 1.05);
            dirt.push([px, h / 2, pz, 1.05, h, 1.05, ang]);
            cap.push([px, h + 0.07, pz, 1.1, 0.16, 1.1, ang]);
            block(px - 0.7, pz - 0.7, px + 0.7, pz + 0.7);
        }
    });
    inst(new THREE.BoxGeometry(1, 1, 1), mat(0x8a6238), dirt, true);
    inst(new THREE.BoxGeometry(1, 1, 1), mat(0x8fbc3c), cap);

    // Gerombol wit bunder (ijo tuwo, oranye, abang)
    const leaves = [], trunks = [];
    const tree = (px, pz, color) => {
        const s = R(0.85, 1.25);
        trunks.push([px, 0.45 * s, pz, 0.2 * s, 0.9 * s, 0.2 * s]);
        leaves.push([px, 1.45 * s, pz, 1.05 * s, 1.0 * s, 1.05 * s, R(0, 6), color]);
        leaves.push([px + R(-0.3, 0.3), 2.25 * s, pz + R(-0.3, 0.3), 0.7 * s, 0.7 * s, 0.7 * s, R(0, 6), color]);
    };
    const clumps = [[-30, -18, 9], [-6, -19, 7], [30, -18, 9], [-27, -3, 8], [-9, 9, 24], [-4, 12, 12], [17, -4, 10], [27, 8, 14], [-28, 18, 16], [6, 21, 14]];
    clumps.forEach(([cx, cz, n]) => {
        const rad = Math.sqrt(n) * 0.85;
        const accent = R() > 0.5 ? 0xd99a3a : 0xc8452f;
        for (let i = 0; i < n; i++) {
            const a = i * 2.4, r = rad * Math.sqrt((i + 0.5) / n);
            tree(FIELD_X + cx + Math.cos(a) * r, cz + Math.sin(a) * r, i >= n - 3 ? accent : (i % 2 ? 0x2f7048 : 0x3b8250));
        }
        block(FIELD_X + cx - rad * 0.8, cz - rad * 0.8, FIELD_X + cx + rad * 0.8, cz + rad * 0.8);
    });
    // Pager alas neng pinggir
    for (let px = -40; px <= 40; px += 2.2) tree(FIELD_X + px, 29 + R(-1.5, 1.5), 0x2f7048);
    for (let pz = -24; pz <= 27; pz += 2.2) {
        tree(FIELD_X - 39 + R(-1.5, 1), pz, R() > 0.8 ? 0xd99a3a : 0x3b8250);
        if (Math.abs(pz) > 5) tree(FIELD_X + 39 + R(-1, 1.5), pz, 0x2f7048);
    }
    inst(new THREE.IcosahedronGeometry(1, 1), mat(0xffffff), leaves, true);
    inst(new THREE.CylinderGeometry(1, 1.3, 1, 6), mat(0x6b4a2e), trunks);

    // Suket, kembang, watu (instancing: 3 draw call)
    const tufts = [], flowers = [], rocks = [];
    for (let i = 0; i < 160; i++) {
        const px = FIELD_X + R(-37, 37), pz = R(-23, 27);
        for (let k = 0; k < 4; k++) tufts.push([px + R(-0.6, 0.6), 0.2, pz + R(-0.6, 0.6), 0.12, R(0.3, 0.6), 0.12, R(0, 6)]);
        for (let k = 0; k < 2; k++) flowers.push([px + R(-2, 2), 0.14, pz + R(-2, 2), 0.11, 0.11, 0.11, 0, i % 3 ? 0xd9432f : (i % 2 ? 0x3567d6 : 0xfff1c9)]);
        if (i % 8 === 0) rocks.push([px, 0.1, pz + 1.5, R(0.2, 0.45), R(0.15, 0.3), R(0.2, 0.45), R(0, 6)]);
    }
    inst(new THREE.ConeGeometry(1, 1, 4), mat(0x6f9e35), tufts);
    inst(new THREE.IcosahedronGeometry(1, 0), mat(0xffffff), flowers);
    inst(new THREE.IcosahedronGeometry(1, 0), mat(0x9a9488), rocks, true);

    fieldPortal = makePortal('➡ Kota JanPanase');
    fieldPortal.position.set(FIELD_PORTAL.x, 0, FIELD_PORTAL.z);
    fieldPortal.rotation.y = -0.5;
    fieldGroup.add(fieldPortal);

    [[-14, -3], [2, -6], [-20, 12], [12, 5]].forEach(([ex, ez]) => spawnEnemy(FIELD_X + ex, ez, mat));
    scene.add(fieldGroup);
}

// Musuh ungu + tanda seru + garis area pandang oranye
function spawnEnemy(x, z, mat) {
    const g = new THREE.Group();
    const bodyM = mat(0x7a3f78, { emissive: 0x000000 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), bodyM);
    body.scale.y = 1.15; body.position.y = 0.75; body.castShadow = true;
    const eyeM = new THREE.MeshBasicMaterial({ color: 0xfff27a });
    [-0.22, 0.22].forEach((o) => {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), eyeM); e.position.set(o, 0.95, 0.6); g.add(e);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 6), bodyM); horn.position.set(o * 1.7, 1.6, 0); horn.rotation.z = -o * 1.6; g.add(horn);
    });
    const bang = makeCoordLabel('!', 2.4, 0.6, '#d92c2c'); bang.position.y = 2.5; bang.visible = false;
    const pts = [new THREE.Vector3(0, 0.08, 0)];
    for (let i = 0; i <= 14; i++) { const a = -0.6 + (i / 14) * 1.2; pts.push(new THREE.Vector3(Math.sin(a) * 7, 0.08, Math.cos(a) * 7)); }
    pts.push(new THREE.Vector3(0, 0.08, 0));
    const cone = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xff8a2a }));
    g.add(body, bang, cone);
    g.position.set(x, 0, z);
    fieldGroup.add(g);
    enemies.push({ g, bodyM, bang, cone, home: { x, z }, hp: 3, dir: x % 6, flash: 0, dead: 0, chase: false });
}

function setupFieldWorld() {
    // Cathet kabeh obyek kota ben iso didhelikne (GPU enteng)
    cityObjects = scene.children.filter((o) => !o.isLight && o !== sunLight.target && o !== targetMarkerRing && o !== playerGroup && !walkDustPool.some((d) => d.sprite === o || d.spr === o));
    cityPortal = makePortal('⬅ Padang Barat');
    cityPortal.position.set(CITY_PORTAL.x, 0, CITY_PORTAL.z);
    cityPortal.rotation.y = 0.5;
    // Visual portal nganggo sing neng gerbang; kene mung tulisan "Padang Barat"
    cityPortal.children.slice().forEach((c) => { if (!c.isSprite) cityPortal.remove(c); else c.position.y = 6; });
    scene.add(cityPortal);
    cityObjects.push(cityPortal);
    cityColliders = colliders;
    loadFieldSprites();
}

function setMap(toField, silent) {
    if (toField && !fieldGroup) buildField();
    inField = toField;
    cityObjects.forEach((o) => { o.visible = !toField; });
    if (coordGridGroup) coordGridGroup.visible = !toField && showCoordGrid;
    if (coordPin) coordPin.visible = false;
    if (fieldGroup) fieldGroup.visible = toField;
    colliders = toField ? fieldColliders : cityColliders;

    if (toField && !fieldSprite) {
        const fieldMat = new THREE.MeshStandardMaterial({ map: fieldTex.walk, transparent: true, alphaTest: 0.08, roughness: 0.7, side: THREE.DoubleSide });
        // FIX: yvette_jalan.png background-e PUTIH (255,255,255), dudu transparan.
        // Nek ora dibuang, sprite neng padang ketok kotak putih.
        // Buang mung putih murni > 0.98 (250) ben klambi putih-e ora bolong.
        fieldMat.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n if (diffuseColor.r > 0.98 && diffuseColor.g > 0.98 && diffuseColor.b > 0.98) discard;');
        };
        fieldMat.customProgramCacheKey = () => 'field-yvette-white-discard';
        fieldSprite = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), fieldMat);
        playerGroup.add(fieldSprite);
        fieldShadow = createSpriteShadow(fieldSprite, playerGroup);
    }
    humanSpriteMesh.visible = !toField;
    if (fieldSprite) fieldSprite.visible = toField;
    atkTime = 0;
    playerState.dodgeTimer = 0;
    playerState.targetPos = null;
    if (targetMarkerRing) targetMarkerRing.visible = false;
    closeDialogue();
    portalCooldown = 1.2;
    const p = toField ? { x: FIELD_PORTAL.x - 3.5, z: 0 } : { x: CITY_PORTAL.x + 3.5, z: CITY_PORTAL.z };
    playerState.pos.set(p.x, 0, p.z);
    playerState.facing = toField ? -Math.PI / 2 : Math.PI / 2;
    playerGroup.position.copy(playerState.pos);
    walkDustPool.forEach((d) => { const s = d.sprite || d.spr; if (s) s.visible = false; });
    camera.position.set(p.x * (toField ? 1 : 0.88), 16, p.z + 16);
    if (!silent) showToast(toField ? '🌿 Padang Barat' : '🏰 Kota JanPanase');
}

// Dipanggil saka sihir tembakan neng index.html.
// Balik true nek kena musuh, ben peluru ilang + musuh mental.
function checkMagicHitOnEnemies(pos){
    let hit = false;
    enemies.forEach((e) => {
        if (e.dead) return;
        const dx = e.g.position.x - pos.x, dz = e.g.position.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15){
            hit = true;
            e.hp--; e.flash = 0.25; e.chase = true;
            const len = d || 1;
            e.g.position.x += (dx / len) * 0.7;
            e.g.position.z += (dz / len) * 0.7;
            if (e.hp <= 0){ e.dead = 8; e.g.visible = false; showToast('✨ Musuh kalah!'); }
        }
    });
    return hit;
}

function fieldAttack() {
    if (atkTime > 0 || playerState.attackCooldown > 0) return;
    atkTime = 0.52;
    atkHit = false;
    playerState.attackCooldown = 0.55;
    playerState.targetPos = null;
}

function updateField(dt, elapsed, isMoving) {
    portalCooldown = Math.max(0, portalCooldown - dt);
    const portal = inField ? fieldPortal : cityPortal;
    portal.userData.swirl.rotation.z = -elapsed * 2.5;
    portal.userData.disc.material.opacity = 0.5 + Math.sin(elapsed * 3) * 0.1;
    const at = inField ? FIELD_PORTAL : CITY_PORTAL;
    if (portalCooldown <= 0 && Math.hypot(playerState.pos.x - at.x, playerState.pos.z - at.z) < 1.5) { setMap(!inField); return; }
    if (!inField) return;

    // Frame sprite: serang 4 frame, jalan 4 frame, meneng frame 0
    const attacking = atkTime > 0;
    const tex = attacking ? fieldTex.atk : fieldTex.walk;
    const m = fieldSprite.material;
    if (m.map !== tex) { m.map = tex; fieldShadow.material.map = tex; }
    let col = isMoving ? Math.floor(playerState.animTime * 0.8) % 4 : 0;
    if (attacking) {
        col = Math.min(3, Math.floor((0.52 - atkTime) / 0.13));
        atkTime -= dt;
        if (col >= 2 && !atkHit) {
            atkHit = true;
            enemies.forEach((e) => {
                if (e.dead) return;
                const dx = e.g.position.x - playerState.pos.x, dz = e.g.position.z - playerState.pos.z, d = Math.hypot(dx, dz);
                const front = (dx * Math.sin(playerState.facing) + dz * Math.cos(playerState.facing)) / (d || 1);
                if (d > 4.2 || (d > 1.2 && front < 0.45)) return;
                e.hp--; e.flash = 0.18; e.chase = true;
                e.g.position.x += (dx / (d || 1)) * 0.9; e.g.position.z += (dz / (d || 1)) * 0.9;
                if (e.hp <= 0) { e.dead = 8; e.g.visible = false; showToast('✨ Musuh kalah!'); }
            });
        }
    }
    tex.offset.set(col / 4, 1 - (yvetteDirRowFromFacing(playerState.facing) + 1) / 8);
    fieldSprite.position.y = (playerState.isMounted ? 2.38 : 0) + PH / 2 - 0.04;
    fieldSprite.quaternion.copy(camera.quaternion);
    // Lebar ngetutke ukuran sel file (4 kolom x 8 baris), dadi ora gepeng
    const img = tex.image;
    if (img && img.width) fieldSprite.scale.x = (img.width / 4) / (img.height / 8) * PH / PW;
    m.opacity = playerState.dodgeTimer > 0 ? 0.55 : 1;

    hurtCooldown = Math.max(0, hurtCooldown - dt);
    for (const e of enemies) {
        if (e.dead) {
            e.dead = Math.max(0, e.dead - dt);
            if (!e.dead) { e.hp = 3; e.chase = false; e.g.position.set(e.home.x, 0, e.home.z); e.g.visible = true; }
            continue;
        }
        const dx = playerState.pos.x - e.g.position.x, dz = playerState.pos.z - e.g.position.z, d = Math.hypot(dx, dz);
        const da = Math.atan2(Math.sin(Math.atan2(dx, dz) - e.dir), Math.cos(Math.atan2(dx, dz) - e.dir));
        if (d < 7 && Math.abs(da) < 0.6) e.chase = true;
        if (d > 12) e.chase = false;
        let tx = dx, tz = dz, speed = 3.2;
        if (!e.chase) { tx = e.home.x - e.g.position.x; tz = e.home.z - e.g.position.z; speed = Math.hypot(tx, tz) > 0.3 ? 2 : 0; e.dir += dt * 0.5; }
        const len = Math.hypot(tx, tz) || 1;
        if (speed && !(e.chase && d < 1.3)) {
            e.dir = Math.atan2(tx, tz);
            const nx = e.g.position.x + (tx / len) * speed * dt, nz = e.g.position.z + (tz / len) * speed * dt;
            if (isWalkablePosition(nx, e.g.position.z)) e.g.position.x = nx;
            if (isWalkablePosition(e.g.position.x, nz)) e.g.position.z = nz;
        }
        e.g.rotation.y = e.dir;
        e.bang.visible = e.chase;
        e.cone.visible = !e.chase;
        e.flash = Math.max(0, e.flash - dt);
        e.bodyM.emissive.setHex(e.flash ? 0xffffff : 0x000000);
        if (d < 1.4 && hurtCooldown <= 0 && playerState.dodgeTimer <= 0) {
            hurtCooldown = 1.4;
            playerState.hp--;
            showToast('💥 Kena serang!');
            if (playerState.hp <= 0) { playerState.hp = playerState.maxHp; setMap(false, true); showToast('Pingsan… balik neng kota.'); return; }
        }
    }
}

function drawFieldMinimap(ctx, w, h) {
    const s = 2.6, mx = (wx) => w / 2 + (wx - playerState.pos.x) * s, mz = (wz) => h / 2 + (wz - playerState.pos.z) * s;
    ctx.fillStyle = '#9dbb45'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1fb4d8'; ctx.fillRect(0, 0, w, mz(-26));
    ctx.fillStyle = '#35694a';
    fieldColliders.forEach((c) => ctx.fillRect(mx(c.minX), mz(c.minZ), (c.maxX - c.minX) * s, (c.maxZ - c.minZ) * s));
    const dot = (px, pz, color, r) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(mx(px), mz(pz), r, 0, 7); ctx.fill(); };
    enemies.forEach((e) => { if (!e.dead) dot(e.g.position.x, e.g.position.z, '#a0246f', 3.5); });
    dot(FIELD_PORTAL.x, FIELD_PORTAL.z, '#45f0e0', 5);
    dot(playerState.pos.x, playerState.pos.z, '#ffffff', 4);
}

