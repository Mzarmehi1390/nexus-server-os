# NEXUS SERVER OS — Testing

## API
```
cd api && npm test
```

## Agent
```
cd agent && npm test
```

## Web
```
cd web && npm test && npm run build
```

## ISO/Image
Requires a capable build host. See BUILD.md.

## Full suite
```
npm test
```
Runs build tests, API tests (including health check and CORS tests), and agent tests (3).

## Web
```
cd web && npm test && npm run build
```
