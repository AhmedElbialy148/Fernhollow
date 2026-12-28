/** Web app entry point: dispatches `{ action, data }` to a handler in ENDPOINTS. */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (!Object.prototype.hasOwnProperty.call(ENDPOINTS, body.action)) throw new Error('Invalid endpoint');
    return json({ status: 'OK', result: ENDPOINTS[body.action](body) });
  } catch (err) {
    console.error(err.stack);
    return json({ status: 'ERROR', message: err.message });
  }
}

function doGet() {
  return json({ status: 'OK', message: 'API is running' });
}

function json(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
