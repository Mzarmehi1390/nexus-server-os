const { createApp } = require('./app');
const app = createApp();
const port = process.env.PORT || 9443;
app.listen(port, () => console.log(`NEXUS agent listening on ${port}`));
