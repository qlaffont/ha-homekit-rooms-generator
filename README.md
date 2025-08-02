# Home Assistant HomeKit Rooms Generator

Automatically generates HomeKit configuration for Home Assistant by grouping entities by room/area.

## Features

- **Automatic room detection**: Groups entities by their assigned areas in Home Assistant
- **Domain filtering**: Include or exclude entities by domain (light, switch, sensor, etc.)
- **WebSocket integration**: Uses Home Assistant's WebSocket API for real-time data
- **YAML configuration**: Updates your `configuration.yaml` file automatically

## Environment Variables

| Variable                  | Description                                            | Default                           |
| ------------------------- | ------------------------------------------------------ | --------------------------------- |
| `HA_URL`                  | Home Assistant URL                                     | `http://homeassistant.local:8123` |
| `HA_TOKEN`                | Long-lived access token                                | Required                          |
| `HA_CONFIG_PATH`          | Path to configuration.yaml                             | Required                          |
| `START_PORT`              | Starting port for HomeKit bridges                      | `21064`                           |
| `INCLUDE_DOMAINS`         | Comma-separated list of domains to include             | All domains                       |
| `EXCLUDE_DOMAINS`         | Comma-separated list of domains to exclude             | None                              |
| `EXCLUDE_ENTITIES`        | Comma-separated list of specific entity IDs to exclude | None                              |
| `EXCLUDE_ROOMS`           | Comma-separated list of room names to exclude          | None                              |
| `EXCLUDE_UNDEFINED_ROOMS` | Exclude rooms named "Unknown" (set to 'true')          | false                             |

## Domain Filtering

You can filter entities by their domain using `INCLUDE_DOMAINS` or `EXCLUDE_DOMAINS`. All filtering options support glob patterns:

### Include only specific domains:
```bash
INCLUDE_DOMAINS=light,switch,climate
# Or with glob patterns:
INCLUDE_DOMAINS=light*,switch*
```

### Exclude specific domains:
```bash
EXCLUDE_DOMAINS=sensor,weather,zone
# Or with glob patterns:
EXCLUDE_DOMAINS=sensor*,weather*
```

## Entity Filtering

You can exclude specific entities by their entity ID using `EXCLUDE_ENTITIES`:

### Exclude specific entities:
```bash
EXCLUDE_ENTITIES=light.living_room_lamp,sensor.temperature_bedroom,switch.garage_door
# Or with glob patterns:
EXCLUDE_ENTITIES=light.*_lamp,sensor.temperature_*,switch.garage_*
```

## Room Filtering

You can exclude specific rooms or undefined rooms using `EXCLUDE_ROOMS` and `EXCLUDE_UNDEFINED_ROOMS`:

### Exclude specific rooms:
```bash
EXCLUDE_ROOMS=Garage,Basement,Attic
# Or with glob patterns:
EXCLUDE_ROOMS=*garage*,*basement*,*attic*
```

### Exclude undefined rooms:
```bash
EXCLUDE_UNDEFINED_ROOMS=true
```

### Common Home Assistant domains:
- `light` - Light entities
- `switch` - Switch entities  
- `climate` - Climate/HVAC entities
- `cover` - Cover/Blind entities
- `media_player` - Media player entities
- `sensor` - Sensor entities
- `binary_sensor` - Binary sensor entities
- `camera` - Camera entities
- `fan` - Fan entities
- `lock` - Lock entities

## Glob Pattern Support

All filtering options support glob patterns for flexible matching:

### Pattern Examples:
- `*` - Matches any sequence of characters
- `?` - Matches any single character
- `[abc]` - Matches any character in the set (a, b, or c)
- `[!abc]` - Matches any character not in the set
- `light.*` - Matches all light entities
- `*.bedroom` - Matches all entities ending with .bedroom
- `light.living_*` - Matches all living room lights
- `*garage*` - Matches any room containing "garage"

### Practical Examples:
```bash
# Include all light and switch entities
INCLUDE_DOMAINS=light*,switch*

# Exclude all sensor entities except temperature sensors
EXCLUDE_DOMAINS=sensor*,!temperature*

# Exclude all living room lights
EXCLUDE_ENTITIES=light.living_*

# Exclude all rooms containing "garage" or "basement"
EXCLUDE_ROOMS=*garage*,*basement*
```

## Usage

1. Set up your environment variables:
```bash
export HA_URL="http://your-ha-instance:8123"
export HA_TOKEN="your-long-lived-token"
export HA_CONFIG_PATH="/path/to/configuration.yaml"
export INCLUDE_DOMAINS="light*,switch*,climate*"  # Optional
export EXCLUDE_ENTITIES="light.living_*,sensor.temperature_*,switch.garage_*"  # Optional
export EXCLUDE_ROOMS="*garage*,*basement*"  # Optional
export EXCLUDE_UNDEFINED_ROOMS="true"  # Optional
```

2. Run the generator:
```bash
node index.js
```

3. Restart Home Assistant to apply the new HomeKit configuration.

## Example Output

```
🔌 WebSocket connected to Home Assistant
✅ WebSocket authenticated successfully
🔍 Including domains: light, switch, climate
🚫 Excluding entities: light.living_room_lamp, sensor.temperature_bedroom
🚫 Excluding rooms: Garage, Basement
🚫 Excluding undefined rooms
📊 Entity filtering: 45 excluded, 23 included out of 68 total
🏠 Room filtering: 3 excluded, 5 included out of 8 total
✅ 'homekit' section updated successfully in /config/configuration.yaml
```

## Installation

```bash
npm install
```

## Dependencies

- `ws` - WebSocket client
- `yaml` - YAML parsing and manipulation
- `dotenv` - Environment variable loading 