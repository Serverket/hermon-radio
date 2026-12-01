export async function putProgramas(baseUrl, creds, payload) {
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/programas`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${btoa(`${creds.user}:${creds.pass}`)}`,
    },
    body: JSON.stringify(payload),
  });
  if (response.status === 401 || response.status === 403) throw new Error('unauthorized');
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'schedule-save-failed');
  return data;
}
