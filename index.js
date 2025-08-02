require('dotenv').config();

const WebSocket = require('ws');
const fs = require('fs');
const YAML = require('yaml');

// === Configuration ===
const HA_URL = process.env.HA_URL || 'http://homeassistant.local:8123';
const HA_TOKEN = process.env.HA_TOKEN;
const HA_CONFIG_PATH = process.env.HA_CONFIG_PATH;
const START_PORT = parseInt(process.env.START_PORT, 10) || 21064;

// Domain filtering configuration
const INCLUDE_DOMAINS = process.env.INCLUDE_DOMAINS
	? process.env.INCLUDE_DOMAINS.split(',').map((d) => d.trim())
	: null;
const EXCLUDE_DOMAINS = process.env.EXCLUDE_DOMAINS
	? process.env.EXCLUDE_DOMAINS.split(',').map((d) => d.trim())
	: null;
const EXCLUDE_ENTITIES = process.env.EXCLUDE_ENTITIES
	? process.env.EXCLUDE_ENTITIES.split(',').map((e) => e.trim())
	: null;
const EXCLUDE_ROOMS = process.env.EXCLUDE_ROOMS ? process.env.EXCLUDE_ROOMS.split(',').map((r) => r.trim()) : null;
const EXCLUDE_UNDEFINED_ROOMS = process.env.EXCLUDE_UNDEFINED_ROOMS === 'true';
const DEFAULT_AREA_FOR_UNASSIGNED = process.env.DEFAULT_AREA_FOR_UNASSIGNED || null;

// Convert HTTP URL to WebSocket URL
const WS_URL = HA_URL.replace(/^http/, 'ws') + '/api/websocket';

// === Glob Pattern Matching ===
function matchesGlobPattern(text, pattern) {
	// Convert glob pattern to regex
	const regexPattern = pattern
		.replace(/\./g, '\\.') // Escape dots
		.replace(/\*/g, '.*') // Convert * to .*
		.replace(/\?/g, '.') // Convert ? to .
		.replace(/\[([^\]]*)\]/g, (_match, chars) => {
			// Handle character classes [abc] or [!abc]
			if (chars.startsWith('!')) {
				return `[^${chars.slice(1)}]`;
			}
			return `[${chars}]`;
		});

	const regex = new RegExp(`^${regexPattern}$`);
	return regex.test(text);
}

function matchesAnyPattern(text, patterns) {
	return patterns.some((pattern) => matchesGlobPattern(text, pattern));
}

// === Domain Filtering Functions ===
function getEntityDomain(entityId) {
	return entityId.split('.')[0];
}

function shouldIncludeEntity(entityId) {
	const domain = getEntityDomain(entityId);

	// If include_domains is specified, only include entities from those domains
	if (INCLUDE_DOMAINS && !matchesAnyPattern(domain, INCLUDE_DOMAINS)) {
		return false;
	}

	// If exclude_domains is specified, exclude entities from those domains
	if (EXCLUDE_DOMAINS && matchesAnyPattern(domain, EXCLUDE_DOMAINS)) {
		return false;
	}

	// If exclude_entities is specified, exclude specific entities
	if (EXCLUDE_ENTITIES && matchesAnyPattern(entityId, EXCLUDE_ENTITIES)) {
		return false;
	}

	return true;
}

function debugLog(message) {
	if (process.env.DEBUG) {
		console.debug(`[DEBUG] ${message}`);
	}
}

function shouldIncludeRoom(roomName) {
	// Exclude undefined rooms if specified
	if (EXCLUDE_UNDEFINED_ROOMS && roomName === 'Unknown') {
		return false;
	}

	// Exclude specific rooms if specified
	if (EXCLUDE_ROOMS && matchesAnyPattern(roomName, EXCLUDE_ROOMS)) {
		return false;
	}

	return true;
}

// === WebSocket API Functions ===
function createWebSocketConnection() {
	return new Promise((resolve, reject) => {
		const ws = new WebSocket(WS_URL);

		ws.on('open', () => {
			debugLog('🔌 WebSocket connected to Home Assistant');
		});

		ws.on('message', (data) => {
			if (JSON.parse(data).type === 'auth_required') {
				resolve(ws);
			}
		});

		ws.on('error', (error) => {
			console.error('❌ WebSocket connection error:', error);
			reject(error);
		});

		ws.on('close', () => {
			debugLog('🔌 WebSocket connection closed');
		});
	});
}

function sendWebSocketMessage(ws, message) {
	return new Promise((resolve) => {
		const responseHandler = (data) => {
			const response = JSON.parse(data);
			ws.removeListener('message', responseHandler);
			resolve(response.result);
		};

		ws.on('message', responseHandler);
		ws.send(JSON.stringify(message));
	});
}

async function authenticateWebSocket(ws) {
	const authMessage = {
		type: 'auth',
		access_token: HA_TOKEN,
	};

	await sendWebSocketMessage(ws, authMessage);
	debugLog('✅ WebSocket authenticated successfully');
}

async function getEntitiesViaWebSocket(ws) {
	const entitiesMessage = {
		id: 2,
		type: 'config/entity_registry/list',
	};

	const entities = await sendWebSocketMessage(ws, entitiesMessage);
	return entities;
}

async function getAreasViaWebSocket(ws) {
	const areasMessage = {
		id: 1,
		type: 'config/area_registry/list',
	};

	const areas = await sendWebSocketMessage(ws, areasMessage);
	return areas;
}

async function getDevicesViaWebSocket(ws) {
	const devicesMessage = {
		id: 3,
		type: 'config/device_registry/list',
	};

	const devices = await sendWebSocketMessage(ws, devicesMessage);
	return devices;
}

// === Generate HomeKit Config Block ===
async function generateHomeKitConfigFromStates() {
	const ws = await createWebSocketConnection();

	try {
		await authenticateWebSocket(ws);
		const areas = await getAreasViaWebSocket(ws);
		const entities = await getEntitiesViaWebSocket(ws);
		const devices = await getDevicesViaWebSocket(ws);

		// Log filtering configuration
		if (INCLUDE_DOMAINS) {
			debugLog(`🔍 Including domains: ${INCLUDE_DOMAINS.join(', ')}`);
		}
		if (EXCLUDE_DOMAINS) {
			debugLog(`🚫 Excluding domains: ${EXCLUDE_DOMAINS.join(', ')}`);
		}
		if (EXCLUDE_ENTITIES) {
			debugLog(`🚫 Excluding entities: ${EXCLUDE_ENTITIES.join(', ')}`);
		}
		if (EXCLUDE_ROOMS) {
			debugLog(`🚫 Excluding rooms: ${EXCLUDE_ROOMS.join(', ')}`);
		}
		if (EXCLUDE_UNDEFINED_ROOMS) {
			debugLog(`🚫 Excluding undefined rooms`);
		}
		if (DEFAULT_AREA_FOR_UNASSIGNED) {
			debugLog(`🏠 Assigning unassigned entities to: ${DEFAULT_AREA_FOR_UNASSIGNED}`);
		}

		const roomEntities = {};
		let totalEntities = 0;
		let filteredEntities = 0;

		for (const entity of entities) {
			totalEntities++;
			const entityId = entity.entity_id;
			const roomId = entity.area_id;
			const deviceId = entity.device_id;

			// Apply domain filtering
			if (!shouldIncludeEntity(entityId)) {
				filteredEntities++;
				continue;
			}

			// Try to infer room: use area_id if available, else part of name or default
			let area = 'Unknown';
			const areaFromAreas = areas.find((area) => area.area_id === roomId);

			if (areaFromAreas) {
				area = areaFromAreas.name;
			} else {
				const existingDevice = devices.find((device) => device.id === deviceId);

				if (existingDevice) {
					const areaFromDevices = areas.find((area) => area.area_id === existingDevice.area_id);
					if (areaFromDevices) {
						area = areaFromDevices.name;
					}
				}
			}

			// If still unknown and we have a default area, use it
			if (area === 'Unknown' && DEFAULT_AREA_FOR_UNASSIGNED) {
				area = DEFAULT_AREA_FOR_UNASSIGNED;
			}

			if (!roomEntities[area]) {
				roomEntities[area] = [];
			}
			roomEntities[area].push(entityId);
		}

		// Log filtering summary
		if (INCLUDE_DOMAINS || EXCLUDE_DOMAINS || EXCLUDE_ENTITIES) {
			debugLog(
				`📊 Entity filtering: ${filteredEntities} excluded, ${
					totalEntities - filteredEntities
				} included out of ${totalEntities} total`,
			);
		}

		// Build HomeKit config
		const homekitConfig = [];
		let port = START_PORT;
		let totalRooms = 0;
		let filteredRooms = 0;

		for (const [roomName, entities] of Object.entries(roomEntities)) {
			totalRooms++;

			// Apply room filtering
			if (!shouldIncludeRoom(roomName)) {
				filteredRooms++;
				continue;
			}

			homekitConfig.push({
				name: `HomeKit ${roomName}`,
				port: port++,
				filter: {
					include_entities: entities,
				},
			});
		}

		// Log room filtering summary
		if (EXCLUDE_ROOMS || EXCLUDE_UNDEFINED_ROOMS) {
			debugLog(
				`🏠 Room filtering: ${filteredRooms} excluded, ${
					totalRooms - filteredRooms
				} included out of ${totalRooms} total`,
			);
		}

		return homekitConfig;
	} finally {
		ws.close();
	}
}

// === Update configuration.yaml ===
function updateYamlConfig(existingYaml, newHomekitConfig) {
	const doc = YAML.parseDocument(existingYaml);

	// Replace or create the 'homekit' section
	doc.set('homekit', newHomekitConfig);

	return doc.toString();
}

// === Main Execution ===
(async () => {
	try {
		const newHomekit = await generateHomeKitConfigFromStates();

		const originalYaml = fs.readFileSync(HA_CONFIG_PATH, 'utf8');
		const updatedYaml = updateYamlConfig(originalYaml, newHomekit);

		fs.writeFileSync(HA_CONFIG_PATH, updatedYaml, 'utf8');
		console.log(`✅ 'homekit' section updated successfully in ${HA_CONFIG_PATH}`);
	} catch (err) {
		console.log('❌ Error:', err.message);
	}
})();
