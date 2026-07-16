import { CLUSTER_COLORS, TRAIT_FIELDS, TRAIT_LABELS } from './constants.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lower = (value) => String(value ?? '').trim().toLocaleLowerCase();
const rgba = (hex, alpha) => {
  const value = hex.replace('#', '');
  const number = Number.parseInt(value, 16);
  return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`;
};
const NODE_RADIUS = { min: 28, max: 60 };
const EDGE_WIDTH = { min: 1.4, max: 7.2 };
const CLUSTER_MIN_MEMBERS = 3;
const MAX_CLUSTERS = 18;
const MAX_LAYOUT_FRAMES = 600;
const STABLE_LAYOUT_FRAMES = 36;
const STABLE_MOVEMENT = 0.08;
const pairKey = (left, right) => left < right ? `${left}\u0001${right}` : `${right}\u0001${left}`;

function eachCombination(values, size, callback, start = 0, current = []) {
  if (current.length === size) { callback(current); return; }
  for (let index = start; index <= values.length - (size - current.length); index += 1) eachCombination(values, size, callback, index + 1, [...current, values[index]]);
}

function traitsFor(character) {
  const traits = [];
  if (character.source) traits.push({ key: 'source', value: character.source, label: `source: ${character.source}` });
  for (const field of TRAIT_FIELDS) {
    const value = character.traits?.[field];
    if (value) traits.push({ key: field, value, label: `${TRAIT_LABELS[field]}: ${value}` });
  }
  return traits;
}

function commonTraits(left, right) {
  const rightTraits = new Set(traitsFor(right).map((trait) => `${trait.key}::${lower(trait.value)}`));
  return traitsFor(left).filter((trait) => rightTraits.has(`${trait.key}::${lower(trait.value)}`));
}

function seededPosition(id) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const angle = ((hash >>> 0) % 360) * (Math.PI / 180);
  const radius = 100 + ((hash >>> 8) % 220);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

export class GraphCanvas {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.characters = [];
    this.filters = { minStrength: 1, clusterSimilarity: 3, repulsionStrength: 100, edgeApproachStrength: 100, topN: 0, trait: '', favoritesOnly: false, hiddenMode: 'visible' };
    this.nodes = [];
    this.edges = [];
    this.clusters = [];
    this.clusterById = new Map();
    this.edgeStrengths = new Map();
    this.selectedNodeId = null;
    this.selectedEdge = null;
    this.hover = null;
    this.pan = { x: 0, y: 0 };
    this.panTarget = { x: 0, y: 0 };
    this.zoom = 1;
    this.zoomTarget = 1;
    this.pointer = { x: 0, y: 0 };
    this.drag = null;
    this.autoLayout = true;
    this.imageCache = new Map();
    this.animationFrame = null;
    this.layoutActive = false;
    this.layoutFrameCount = 0;
    this.stableFrameCount = 0;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement);
    this.bindEvents();
    this.resize();
  }

  bindEvents() {
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.callbacks.onInteraction?.();
      const before = this.screenToWorld(event.offsetX, event.offsetY, this.panTarget, this.zoomTarget);
      const factor = event.deltaY < 0 ? 1.14 : 0.87;
      this.zoomTarget = clamp(this.zoomTarget * factor, 0.38, 2.8);
      this.panTarget.x = event.offsetX - this.width / 2 - before.x * this.zoomTarget;
      this.panTarget.y = event.offsetY - this.height / 2 - before.y * this.zoomTarget;
      this.wake();
    }, { passive: false });

    this.canvas.addEventListener('pointerdown', (event) => {
      this.callbacks.onInteraction?.();
      const point = this.screenToWorld(event.offsetX, event.offsetY);
      const node = this.nodeAt(point);
      this.canvas.setPointerCapture(event.pointerId);
      this.drag = node
        ? { kind: 'node', node, pointerId: event.pointerId, moved: false, offsetX: point.x - node.x, offsetY: point.y - node.y, lastX: node.x, lastY: node.y, lastTime: performance.now(), velocityX: 0, velocityY: 0 }
        : { kind: 'pan', pointerId: event.pointerId, moved: false, startX: event.clientX, startY: event.clientY, panX: this.panTarget.x, panY: this.panTarget.y };
      if (node) {
        node.pinned = true;
        this.wakeLayout();
      }
      this.canvas.classList.add(node ? 'is-dragging-node' : 'is-panning');
    });

    this.canvas.addEventListener('pointermove', (event) => {
      const point = this.screenToWorld(event.offsetX, event.offsetY);
      this.pointer = point;
      if (this.drag) {
        if (this.drag.kind === 'node') {
          this.drag.node.x = point.x - this.drag.offsetX;
          this.drag.node.y = point.y - this.drag.offsetY;
          const now = performance.now();
          const elapsed = Math.max(8, now - this.drag.lastTime);
          this.drag.velocityX = ((this.drag.node.x - this.drag.lastX) / elapsed) * 16;
          this.drag.velocityY = ((this.drag.node.y - this.drag.lastY) / elapsed) * 16;
          this.drag.lastX = this.drag.node.x;
          this.drag.lastY = this.drag.node.y;
          this.drag.lastTime = now;
          this.drag.moved = true;
          this.updateClusterGeometry();
          this.wakeLayout();
        } else {
          this.panTarget.x = this.drag.panX + event.clientX - this.drag.startX;
          this.panTarget.y = this.drag.panY + event.clientY - this.drag.startY;
          this.drag.moved = true;
          this.wake();
        }
        return;
      }
      const next = this.nodeAt(point) || this.edgeAt(point);
      if ((next?.type || null) !== (this.hover?.type || null) || next?.id !== this.hover?.id) {
        this.hover = next;
        this.canvas.style.cursor = next?.type === 'node' ? 'pointer' : next?.type === 'edge' ? 'crosshair' : 'grab';
        this.callbacks.onHover?.(next);
        this.requestRender();
      }
    });

    const endPointer = (event) => {
      if (!this.drag || event.pointerId !== this.drag.pointerId) return;
      const drag = this.drag;
      this.drag = null;
      this.canvas.classList.remove('is-dragging-node', 'is-panning');
      if (drag.kind === 'node') {
        drag.node.pinned = false;
        drag.node.vx = drag.velocityX * 0.78;
        drag.node.vy = drag.velocityY * 0.78;
        drag.node.character.position = { x: drag.node.x, y: drag.node.y };
        this.callbacks.onPositionChange?.();
        if (!drag.moved) this.selectNode(drag.node.character.id);
        this.wakeLayout();
      } else if (!drag.moved) {
        const point = this.screenToWorld(event.offsetX, event.offsetY);
        const edge = this.edgeAt(point);
        if (edge) this.selectEdge(edge);
        else this.clearSelection();
      }
      this.requestRender();
    };
    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      const node = this.nodeAt(this.screenToWorld(event.offsetX, event.offsetY));
      if (node) {
        this.selectNode(node.character.id);
        this.callbacks.onContextMenu?.(node.character, event.clientX, event.clientY);
      }
    });
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.draw();
  }

  setCharacters(characters) {
    this.characters = characters;
    this.rebuild();
  }

  setFilters(nextFilters) {
    this.filters = { ...this.filters, ...nextFilters };
    this.rebuild();
  }

  setAutoLayout(enabled) {
    this.autoLayout = enabled;
    if (enabled) this.wakeLayout();
    else {
      this.layoutActive = false;
      this.nodes.forEach((node) => { node.vx = 0; node.vy = 0; });
      this.requestRender();
    }
  }

  rebuild(restart = true) {
    const hiddenMode = this.filters.hiddenMode || (this.filters.showHidden ? 'all' : 'visible');
    const visible = this.characters.filter((character) => hiddenMode === 'all' || (hiddenMode === 'only' ? character.hidden : !character.hidden));
    const traitFilter = lower(this.filters.trait);
    const traitMatched = !traitFilter ? visible : visible.filter((character) =>
      traitsFor(character).some((trait) => `${TRAIT_LABELS[trait.key] || trait.key} ${trait.value}`.toLocaleLowerCase().includes(traitFilter))
    );
    const favored = this.filters.favoritesOnly ? traitMatched.filter((character) => character.favorite) : traitMatched;
    const allEdges = [];
    for (let left = 0; left < favored.length; left += 1) {
      for (let right = left + 1; right < favored.length; right += 1) {
        const common = commonTraits(favored[left], favored[right]);
        if (common.length >= this.filters.minStrength) allEdges.push({ type: 'edge', sourceId: favored[left].id, targetId: favored[right].id, traits: common, strength: common.length });
      }
    }
    const degree = new Map(favored.map((character) => [character.id, 0]));
    allEdges.forEach((edge) => { degree.set(edge.sourceId, degree.get(edge.sourceId) + edge.strength); degree.set(edge.targetId, degree.get(edge.targetId) + edge.strength); });
    const sorted = [...favored].sort((a, b) => (degree.get(b.id) - degree.get(a.id)) || a.name.localeCompare(b.name));
    const shown = this.filters.topN ? sorted.slice(0, this.filters.topN) : sorted;
    const shownIds = new Set(shown.map((character) => character.id));
    this.edges = allEdges.filter((edge) => shownIds.has(edge.sourceId) && shownIds.has(edge.targetId)).map((edge) => ({ ...edge, id: `${edge.sourceId}:${edge.targetId}` }));
    this.nodes = shown.map((character) => {
      const position = character.position || seededPosition(character.id);
      return { type: 'node', id: character.id, character, x: position.x, y: position.y, vx: 0, vy: 0, degree: 0, affinity: 0, radius: 28, cluster: -1, clusterIds: [] };
    });
    this.nodeMap = new Map(this.nodes.map((node) => [node.id, node]));
    this.edges.forEach((edge) => {
      edge.source = this.nodeMap.get(edge.sourceId);
      edge.target = this.nodeMap.get(edge.targetId);
      edge.source.degree += 1;
      edge.target.degree += 1;
      edge.source.affinity += edge.strength;
      edge.target.affinity += edge.strength;
    });
    const degrees = this.nodes.map((node) => node.degree);
    const positiveDegrees = degrees.filter((degree) => degree > 0);
    const minDegree = positiveDegrees.length ? Math.min(...positiveDegrees) : 0;
    const maxDegree = Math.max(...degrees, 0);
    this.nodes.forEach((node) => {
      const normalized = node.degree === 0 ? 0 : maxDegree === minDegree ? 0.58 : 0.25 + 0.75 * ((node.degree - minDegree) / (maxDegree - minDegree));
      node.radius = NODE_RADIUS.min + normalized * (NODE_RADIUS.max - NODE_RADIUS.min);
    });
    const strengths = this.edges.map((edge) => edge.strength);
    const minStrength = strengths.length ? Math.min(...strengths) : 0;
    const maxStrength = Math.max(...strengths, 0);
    this.edges.forEach((edge) => {
      const normalized = maxStrength === minStrength ? 0.56 : 0.2 + 0.8 * ((edge.strength - minStrength) / (maxStrength - minStrength));
      edge.width = EDGE_WIDTH.min + normalized * (EDGE_WIDTH.max - EDGE_WIDTH.min);
    });
    this.analyzeClusters();
    if (this.selectedNodeId && !this.nodeMap.has(this.selectedNodeId)) this.selectedNodeId = null;
    if (this.selectedEdge && !this.edges.includes(this.selectedEdge)) this.selectedEdge = null;
    this.callbacks.onGraphChange?.({ nodes: this.nodes, edges: this.edges });
    this.draw();
    if (restart) this.wakeLayout();
  }

  analyzeClusters() {
    const threshold = clamp(Number(this.filters.clusterSimilarity) || 3, 2, 7);
    const traitGroups = new Map();
    const traitDetails = new Map();
    const nodeTraits = new Map();
    this.edgeStrengths = new Map(this.edges.map((edge) => [pairKey(edge.sourceId, edge.targetId), edge.strength]));

    for (const node of this.nodes) {
      const tokens = [...new Set(traitsFor(node.character).map((trait) => {
        const token = `${trait.key}::${lower(trait.value)}`;
        traitDetails.set(token, trait);
        return token;
      }))].sort();
      nodeTraits.set(node.id, new Set(tokens));
      if (tokens.length < threshold) continue;
      eachCombination(tokens, threshold, (combination) => {
        const signature = combination.join('|');
        if (!traitGroups.has(signature)) traitGroups.set(signature, new Set());
        traitGroups.get(signature).add(node.id);
      });
    }

    const groupsByMembers = new Map();
    for (const members of traitGroups.values()) {
      if (members.size < CLUSTER_MIN_MEMBERS) continue;
      const memberIds = [...members].sort();
      let fullyConnected = true;
      for (let left = 0; left < memberIds.length && fullyConnected; left += 1) {
        for (let right = left + 1; right < memberIds.length; right += 1) {
          if ((this.edgeStrengths.get(pairKey(memberIds[left], memberIds[right])) || 0) < threshold) { fullyConnected = false; break; }
        }
      }
      if (!fullyConnected) continue;
      const signature = memberIds.join('|');
      if (!groupsByMembers.has(signature)) groupsByMembers.set(signature, memberIds);
    }

    const candidates = [...groupsByMembers.values()].map((memberIds) => {
      const [firstId, ...otherIds] = memberIds;
      const commonTokens = [...nodeTraits.get(firstId)].filter((token) => otherIds.every((id) => nodeTraits.get(id).has(token)));
      const totalStrength = memberIds.reduce((sum, id, index) => sum + memberIds.slice(index + 1).reduce((pairSum, peerId) => pairSum + (this.edgeStrengths.get(pairKey(id, peerId)) || 0), 0), 0);
      return { memberIds, sharedTraits: commonTokens.map((token) => traitDetails.get(token)), score: memberIds.length * commonTokens.length + totalStrength / Math.max(1, memberIds.length) };
    }).filter((group) => group.sharedTraits.length >= threshold).sort((left, right) => right.score - left.score || right.memberIds.length - left.memberIds.length || right.sharedTraits.length - left.sharedTraits.length || left.memberIds.join('|').localeCompare(right.memberIds.join('|'))).slice(0, MAX_CLUSTERS);

    this.clusters = candidates.map((group, id) => ({ ...group, id, center: { x: 0, y: 0 }, radius: 0 }));
    this.clusterById = new Map(this.clusters.map((cluster) => [cluster.id, cluster]));
    this.nodes.forEach((node) => { node.clusterIds = []; node.cluster = -1; });
    this.clusters.forEach((cluster) => cluster.memberIds.forEach((id) => this.nodeMap.get(id)?.clusterIds.push(cluster.id)));
    this.nodes.forEach((node) => {
      const primary = [...node.clusterIds].map((id) => this.clusterById.get(id)).sort((left, right) => right.score - left.score)[0];
      node.cluster = primary?.id ?? -1;
    });
    this.edges.forEach((edge) => { edge.cluster = edge.source.clusterIds.find((id) => edge.target.clusterIds.includes(id)) ?? -1; });
    this.updateClusterGeometry();
  }

  updateClusterGeometry() {
    for (const cluster of this.clusters) {
      const members = cluster.memberIds.map((id) => this.nodeMap.get(id)).filter(Boolean);
      if (!members.length) continue;
      const center = { x: members.reduce((sum, node) => sum + node.x, 0) / members.length, y: members.reduce((sum, node) => sum + node.y, 0) / members.length };
      cluster.center = center;
      cluster.radius = Math.max(...members.map((node) => Math.hypot(node.x - center.x, node.y - center.y) + node.radius)) + 35 + Math.min(22, cluster.sharedTraits.length * 3);
    }
  }

  sharedCluster(left, right) { return left.clusterIds?.find((id) => right.clusterIds?.includes(id)); }

  edgeStrength(left, right) { return this.edgeStrengths.get(pairKey(left.id, right.id)) || 0; }

  wake() {
    this.scheduleFrame();
  }

  wakeLayout() {
    this.layoutActive = this.autoLayout && this.nodes.length > 0;
    this.layoutFrameCount = 0;
    this.stableFrameCount = 0;
    this.scheduleFrame();
  }

  requestRender() {
    this.scheduleFrame();
  }

  scheduleFrame() {
    if (this.animationFrame) return;
    this.animationFrame = requestAnimationFrame(() => {
      this.animationFrame = null;
      const movingView = this.smoothView();
      if (this.autoLayout && this.layoutActive && this.nodes.length) {
        const movement = this.simulate();
        this.layoutFrameCount += 1;
        this.stableFrameCount = movement < STABLE_MOVEMENT ? this.stableFrameCount + 1 : 0;
        if (this.stableFrameCount >= STABLE_LAYOUT_FRAMES || this.layoutFrameCount >= MAX_LAYOUT_FRAMES) {
          this.layoutActive = false;
          this.nodes.forEach((node) => { node.vx = 0; node.vy = 0; });
        }
      }
      this.draw();
      if (movingView || this.layoutActive) this.scheduleFrame();
    });
  }

  smoothView() {
    const panDistance = Math.hypot(this.panTarget.x - this.pan.x, this.panTarget.y - this.pan.y);
    const zoomDistance = Math.abs(this.zoomTarget - this.zoom);
    if (panDistance < 0.08 && zoomDistance < 0.0005) {
      this.pan.x = this.panTarget.x; this.pan.y = this.panTarget.y; this.zoom = this.zoomTarget;
      return false;
    }
    this.pan.x += (this.panTarget.x - this.pan.x) * 0.24;
    this.pan.y += (this.panTarget.y - this.pan.y) * 0.24;
    this.zoom += (this.zoomTarget - this.zoom) * 0.21;
    return true;
  }

  simulate() {
    const nodes = this.nodes;
    const clusterThreshold = clamp(Number(this.filters.clusterSimilarity) || 3, 2, 7);
    const unrelatedThreshold = Math.max(1, clusterThreshold - 1);
    const repulsionStrength = clamp(Number(this.filters.repulsionStrength) || 100, 50, 240) / 100;
    const edgeApproachStrength = clamp(Number(this.filters.edgeApproachStrength) || 100, 40, 220) / 100;
    this.updateClusterGeometry();
    for (let left = 0; left < nodes.length; left += 1) {
      for (let right = left + 1; right < nodes.length; right += 1) {
        const a = nodes[left]; const b = nodes[right];
        let dx = b.x - a.x; let dy = b.y - a.y;
        let distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < 1) { dx = (Math.random() - 0.5) * 0.5; dy = (Math.random() - 0.5) * 0.5; distanceSquared = 1; }
        const distance = Math.sqrt(distanceSquared);
        const repel = 14000 / distanceSquared;
        const collision = Math.max(0, (a.radius + b.radius + 28 - distance) * 0.05);
        const sharedCluster = this.sharedCluster(a, b);
        const similarity = this.edgeStrength(a, b);
        const clusterMultiplier = sharedCluster !== undefined ? 0.5 : similarity >= clusterThreshold ? 0.82 : similarity > unrelatedThreshold ? 1.45 : 2.35;
        const force = (repel + collision) * clusterMultiplier * repulsionStrength;
        const ux = dx / distance; const uy = dy / distance;
        a.vx -= ux * force; a.vy -= uy * force;
        b.vx += ux * force; b.vy += uy * force;
      }
    }
    for (const edge of this.edges) {
      const { source, target } = edge;
      const dx = target.x - source.x; const dy = target.y - source.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const desired = 184 - Math.min(72, edge.strength * 16);
      const pull = (distance - desired) * 0.0025 * edge.strength * edgeApproachStrength * (this.sharedCluster(source, target) !== undefined ? 1.25 : 1);
      source.vx += (dx / distance) * pull; source.vy += (dy / distance) * pull;
      target.vx -= (dx / distance) * pull; target.vy -= (dy / distance) * pull;
    }
    this.applyClusterForces(clusterThreshold, unrelatedThreshold, repulsionStrength);
    for (const node of nodes) {
      if (node.pinned) { node.vx = 0; node.vy = 0; continue; }
      node.vx = (node.vx - node.x * 0.00055) * 0.84;
      node.vy = (node.vy - node.y * 0.00055) * 0.84;
    }
    this.stabilizeRigidMotion();
    let maximumMovement = 0;
    for (const node of nodes) {
      if (node.pinned) continue;
      const moveX = clamp(node.vx, -20, 20);
      const moveY = clamp(node.vy, -20, 20);
      node.x += moveX; node.y += moveY;
      node.character.position = { x: node.x, y: node.y };
      maximumMovement = Math.max(maximumMovement, Math.hypot(moveX, moveY));
    }
    this.updateClusterGeometry();
    return maximumMovement;
  }

  stabilizeRigidMotion() {
    const nodes = this.nodes.filter((node) => !node.pinned);
    if (nodes.length < 2) return;
    const centerX = nodes.reduce((sum, node) => sum + node.x, 0) / nodes.length;
    const centerY = nodes.reduce((sum, node) => sum + node.y, 0) / nodes.length;
    const velocityX = nodes.reduce((sum, node) => sum + node.vx, 0) / nodes.length;
    const velocityY = nodes.reduce((sum, node) => sum + node.vy, 0) / nodes.length;
    let angularMomentum = 0;
    let moment = 0;
    for (const node of nodes) {
      const dx = node.x - centerX;
      const dy = node.y - centerY;
      angularMomentum += dx * (node.vy - velocityY) - dy * (node.vx - velocityX);
      moment += dx * dx + dy * dy;
    }
    const angularVelocity = moment > 1 ? angularMomentum / moment : 0;
    for (const node of nodes) {
      const dx = node.x - centerX;
      const dy = node.y - centerY;
      node.vx = node.vx - velocityX * 0.92 + angularVelocity * dy * 0.96;
      node.vy = node.vy - velocityY * 0.92 - angularVelocity * dx * 0.96;
    }
  }

  applyClusterForces(threshold, unrelatedThreshold, repulsionStrength) {
    for (const cluster of this.clusters) {
      const members = cluster.memberIds.map((id) => this.nodeMap.get(id)).filter(Boolean);
      const cohesion = 0.00075 + cluster.sharedTraits.length * 0.00022;
      for (const member of members) {
        member.vx += (cluster.center.x - member.x) * cohesion;
        member.vy += (cluster.center.y - member.y) * cohesion;
      }
      for (const node of this.nodes) {
        if (node.clusterIds.includes(cluster.id)) continue;
        let dx = node.x - cluster.center.x; let dy = node.y - cluster.center.y;
        let distance = Math.hypot(dx, dy);
        if (distance < 1) { dx = 0.7; dy = -0.5; distance = 1; }
        const strongestLink = Math.max(0, ...members.map((member) => this.edgeStrength(node, member)));
        const unrelated = strongestLink <= unrelatedThreshold;
        const boundary = cluster.radius + node.radius + (strongestLink >= threshold ? 0 : unrelated ? 64 : 34);
        if (distance >= boundary) continue;
        const force = (boundary - distance) * (strongestLink >= threshold ? 0.003 : unrelated ? 0.028 : 0.012) * repulsionStrength;
        const ux = dx / distance; const uy = dy / distance;
        node.vx += ux * force; node.vy += uy * force;
        for (const member of members) { member.vx -= ux * force * 0.18 / members.length; member.vy -= uy * force * 0.18 / members.length; }
      }
    }

    for (let leftIndex = 0; leftIndex < this.clusters.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < this.clusters.length; rightIndex += 1) {
        const left = this.clusters[leftIndex]; const right = this.clusters[rightIndex];
        const leftMembers = left.memberIds.map((id) => this.nodeMap.get(id)).filter(Boolean);
        const rightMembers = right.memberIds.map((id) => this.nodeMap.get(id)).filter(Boolean);
        const sharedMembers = left.memberIds.filter((id) => right.memberIds.includes(id)).length;
        let linkTotal = 0; let linkCount = 0; let strongLinks = 0; let supportingLinks = 0;
        for (const member of leftMembers) for (const peer of rightMembers) if (member.id !== peer.id) {
          const similarity = this.edgeStrength(member, peer);
          linkTotal += similarity; linkCount += 1;
          if (similarity >= threshold) strongLinks += 1;
          if (similarity > unrelatedThreshold) supportingLinks += 1;
        }
        const averageSimilarity = linkCount ? linkTotal / linkCount : 0;
        const canOverlap = sharedMembers >= 2 || (sharedMembers > 0 && left.sharedTraits.length > threshold && right.sharedTraits.length > threshold) || averageSimilarity >= threshold + 0.8;
        const canDrawCloser = strongLinks >= CLUSTER_MIN_MEMBERS || supportingLinks >= CLUSTER_MIN_MEMBERS || averageSimilarity >= threshold;
        const unrelated = !sharedMembers && supportingLinks === 0;
        let dx = right.center.x - left.center.x; let dy = right.center.y - left.center.y;
        let distance = Math.hypot(dx, dy);
        if (distance < 1) { dx = 0.6; dy = 0.8; distance = 1; }
        const desiredDistance = canOverlap ? (left.radius + right.radius) * 0.46 : canDrawCloser ? (left.radius + right.radius) * 0.72 : left.radius + right.radius + (unrelated ? 86 : 44);
        if (distance >= desiredDistance) continue;
        const force = (desiredDistance - distance) * (canOverlap ? 0.0018 : unrelated ? 0.011 : 0.0055) * repulsionStrength;
        const ux = dx / distance; const uy = dy / distance;
        for (const member of leftMembers) if (!right.memberIds.includes(member.id)) { member.vx -= ux * force / leftMembers.length; member.vy -= uy * force / leftMembers.length; }
        for (const member of rightMembers) if (!left.memberIds.includes(member.id)) { member.vx += ux * force / rightMembers.length; member.vy += uy * force / rightMembers.length; }
      }
    }
  }

  worldToScreen(x, y, pan = this.pan, zoom = this.zoom) { return { x: this.width / 2 + pan.x + x * zoom, y: this.height / 2 + pan.y + y * zoom }; }
  screenToWorld(x, y, pan = this.pan, zoom = this.zoom) { return { x: (x - this.width / 2 - pan.x) / zoom, y: (y - this.height / 2 - pan.y) / zoom }; }

  nodeAt(point) {
    for (const node of [...this.nodes].sort((a, b) => b.radius - a.radius)) if (Math.hypot(point.x - node.x, point.y - node.y) <= node.radius) return node;
    return null;
  }

  edgeAt(point) {
    let best = null; let bestDistance = 10 / this.zoom;
    for (const edge of this.edges) {
      const { source, target } = edge;
      const dx = target.x - source.x; const dy = target.y - source.y;
      const length = dx * dx + dy * dy;
      const t = length ? clamp(((point.x - source.x) * dx + (point.y - source.y) * dy) / length, 0, 1) : 0;
      const distance = Math.hypot(point.x - (source.x + dx * t), point.y - (source.y + dy * t));
      const threshold = Math.max(bestDistance, ((edge.width || EDGE_WIDTH.min) + 7) / this.zoom);
      if (distance < threshold) { bestDistance = distance; best = edge; }
    }
    return best;
  }

  selectNode(id) {
    this.selectedNodeId = id;
    this.selectedEdge = null;
    this.callbacks.onSelection?.({ type: 'node', character: this.nodeMap.get(id)?.character });
    this.requestRender();
  }

  selectEdge(edge) {
    this.selectedNodeId = null;
    this.selectedEdge = edge;
    this.callbacks.onSelection?.({ type: 'edge', edge });
    this.requestRender();
  }

  clearSelection() {
    this.selectedNodeId = null;
    this.selectedEdge = null;
    this.callbacks.onSelection?.(null);
    this.requestRender();
  }

  recenter() {
    if (!this.nodes.length) return;
    const x = this.nodes.reduce((sum, node) => sum + node.x, 0) / this.nodes.length;
    const y = this.nodes.reduce((sum, node) => sum + node.y, 0) / this.nodes.length;
    this.nodes.forEach((node) => { node.x -= x; node.y -= y; node.character.position = { x: node.x, y: node.y }; });
    this.panTarget = { x: 0, y: 0 }; this.zoomTarget = 1; this.wake();
  }

  clusterColor(cluster) { return cluster >= 0 ? CLUSTER_COLORS[cluster % CLUSTER_COLORS.length] : '#8390a9'; }

  draw() {
    this.drawScene(this.ctx, this.width, this.height, true);
  }

  drawScene(ctx, width, height, includePortraits = true) {
    ctx.clearRect(0, 0, width, height);
    const backdrop = ctx.createRadialGradient(width * 0.62, height * 0.35, 0, width * 0.54, height * 0.45, Math.max(width, height));
    backdrop.addColorStop(0, '#242143'); backdrop.addColorStop(0.54, '#15142a'); backdrop.addColorStop(1, '#0c0d19');
    ctx.fillStyle = backdrop; ctx.fillRect(0, 0, width, height);
    this.drawConstellationDust(ctx, width, height);
    if (!this.nodes.length) return;
    ctx.save();
    ctx.translate(width / 2 + this.pan.x, height / 2 + this.pan.y); ctx.scale(this.zoom, this.zoom);
    this.drawClusterHalos(ctx);
    this.drawEdges(ctx);
    this.drawNodes(ctx, includePortraits);
    ctx.restore();
  }

  drawConstellationDust(ctx, width, height) {
    ctx.fillStyle = 'rgba(199, 202, 255, 0.17)';
    for (let index = 0; index < 56; index += 1) {
      const x = ((index * 191) % width) + (index % 3) * 0.7;
      const y = ((index * 113) % height) + (index % 5) * 0.5;
      ctx.fillRect(x, y, index % 7 === 0 ? 1.5 : 1, index % 7 === 0 ? 1.5 : 1);
    }
  }

  drawClusterHalos(ctx) {
    for (const cluster of this.clusters) {
      const { center, radius } = cluster;
      if (!radius) continue;
      const color = this.clusterColor(cluster.id);
      const gradient = ctx.createRadialGradient(center.x, center.y, Math.max(0, radius * 0.18), center.x, center.y, radius);
      gradient.addColorStop(0, rgba(color, 0.15)); gradient.addColorStop(0.68, rgba(color, 0.045)); gradient.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(center.x, center.y, radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba(color, 0.22); ctx.lineWidth = 1.2; ctx.setLineDash([5, 7]); ctx.beginPath(); ctx.arc(center.x, center.y, radius, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  drawEdges(ctx) {
    const selectedNode = this.selectedNodeId;
    for (const edge of this.edges) {
      const isSelected = this.selectedEdge === edge;
      const connected = selectedNode && (edge.sourceId === selectedNode || edge.targetId === selectedNode);
      const dim = (selectedNode && !connected) || (this.selectedEdge && !isSelected);
      ctx.beginPath(); ctx.moveTo(edge.source.x, edge.source.y); ctx.lineTo(edge.target.x, edge.target.y);
      ctx.strokeStyle = isSelected ? '#fff3b3' : rgba(this.clusterColor(edge.cluster), dim ? 0.07 : connected ? 0.82 : 0.38);
      ctx.lineWidth = (edge.width || EDGE_WIDTH.min) * (isSelected ? 1.42 : 1);
      if (isSelected) { ctx.shadowColor = '#f9d66d'; ctx.shadowBlur = 12; }
      ctx.stroke(); ctx.shadowBlur = 0;
    }
  }

  imageFor(url, { exportSafeOnly = false } = {}) {
    if (!url) return null;
    if (!this.imageCache.has(url)) {
      const entry = { display: null, safe: null };
      const safeImage = new Image();
      safeImage.crossOrigin = 'anonymous';
      safeImage.referrerPolicy = 'no-referrer';
      safeImage.addEventListener('load', () => { entry.safe = safeImage; entry.display = safeImage; this.requestRender(); });
      safeImage.addEventListener('error', () => {
        const displayImage = new Image();
        displayImage.referrerPolicy = 'no-referrer';
        displayImage.addEventListener('load', () => { entry.display = displayImage; this.requestRender(); });
        displayImage.addEventListener('error', () => this.requestRender());
        displayImage.src = url;
      });
      safeImage.src = url;
      this.imageCache.set(url, entry);
    }
    const entry = this.imageCache.get(url);
    const image = exportSafeOnly ? entry.safe : entry.display;
    return image?.complete && image.naturalWidth ? image : null;
  }

  drawNodes(ctx, includePortraits = true) {
    const selectedNode = this.selectedNodeId;
    const edgeNodes = this.selectedEdge ? new Set([this.selectedEdge.sourceId, this.selectedEdge.targetId]) : null;
    for (const node of this.nodes) {
      const selected = node.id === selectedNode || edgeNodes?.has(node.id);
      const connected = selectedNode && this.edges.some((edge) => (edge.sourceId === selectedNode && edge.targetId === node.id) || (edge.targetId === selectedNode && edge.sourceId === node.id));
      const dim = (selectedNode && !selected && !connected) || (edgeNodes && !selected);
      const alpha = dim ? 0.22 : 1;
      const color = this.clusterColor(node.cluster);
      ctx.save(); ctx.globalAlpha = alpha;
      if (node.character.favorite) { ctx.shadowColor = '#ffd86f'; ctx.shadowBlur = selected ? 27 : 17; }
      ctx.fillStyle = '#1e2036'; ctx.beginPath(); ctx.arc(node.x, node.y, node.radius + (selected ? 4 : 1), 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = selected ? 4 : 2.5; ctx.strokeStyle = node.character.favorite ? '#ffd86f' : color;
      ctx.beginPath(); ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.arc(node.x, node.y, node.radius - 3, 0, Math.PI * 2); ctx.clip();
      const image = includePortraits ? this.imageFor(node.character.api?.image, { exportSafeOnly: includePortraits === 'safe' }) : null;
      if (image) {
        const size = Math.max(image.naturalWidth, image.naturalHeight); const scale = (node.radius * 2) / size;
        ctx.drawImage(image, node.x - (image.naturalWidth * scale) / 2, node.y - (image.naturalHeight * scale) / 2, image.naturalWidth * scale, image.naturalHeight * scale);
      } else {
        ctx.fillStyle = '#25273b'; ctx.fillRect(node.x - node.radius, node.y - node.radius, node.radius * 2, node.radius * 2);
        ctx.fillStyle = '#fff'; ctx.font = `600 ${Math.max(11, node.radius * 0.46)}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(node.character.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(), node.x, node.y + 1);
      }
      ctx.restore();
      ctx.fillStyle = `rgba(246, 247, 255, ${alpha})`; ctx.font = '600 12px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const label = node.character.name.length > 19 ? `${node.character.name.slice(0, 18)}…` : node.character.name;
      ctx.fillText(label, node.x, node.y + node.radius + 9);
      ctx.restore();
    }
  }

  exportDataUrl({ includePortraits = true } = {}) {
    const exportCanvas = document.createElement('canvas');
    const ratio = window.devicePixelRatio || 1;
    exportCanvas.width = Math.round(this.width * ratio);
    exportCanvas.height = Math.round(this.height * ratio);
    const exportContext = exportCanvas.getContext('2d');
    exportContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.drawScene(exportContext, this.width, this.height, includePortraits);
    return exportCanvas.toDataURL('image/png');
  }
}
