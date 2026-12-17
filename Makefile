.PHONY: test build api agent web

test:
	cd api && npm test
	cd agent && npm test

build:
	cd web && npm run build

api:
	cd api && npm start

agent:
	cd agent && npm start

web:
	cd web && npm run dev
