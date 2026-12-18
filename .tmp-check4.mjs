export default async function run(page) {
  await page.setViewportSize({ width: 1280, height: 900 });

  // POST: ixcsoft desabilitado no Postman -> deve aparecer como inativo e o cURL deve usar ixcsoft: inserir
  await page.goto('http://localhost:4173/#/request/cliente-inserir');
  await page.waitForSelector('.page-header h1');
  await page.waitForTimeout(250);
  const post = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.data-table tbody tr')).slice(0, 3).map((tr) => ({
      cls: tr.className,
      text: tr.textContent.replace(/\s+/g, ' ').trim(),
    }));
    const kv = Array.from(document.querySelectorAll('.kv dt')).map((dt) => dt.textContent + '=' + dt.nextElementSibling.textContent.trim());
    const curl = Array.from(document.querySelectorAll('.code-block code')).map((c) => c.textContent).join('\n');
    return {
      rows,
      kv,
      curlHasIxcInserir: curl.includes('ixcsoft: inserir'),
      curlHasAuth: curl.includes('Authorization: Basic'),
    };
  });
  await page.screenshot({ path: '.tmp-post.png' });

  // GET: ixcsoft ativo listar
  await page.goto('http://localhost:4173/#/request/cliente-listar');
  await page.waitForSelector('.page-header h1');
  await page.waitForTimeout(250);
  const get = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.data-table tbody tr')).slice(0, 3).map((tr) => tr.textContent.replace(/\s+/g, ' ').trim());
    const curl = Array.from(document.querySelectorAll('.code-block code')).map((c) => c.textContent).join('\n');
    return { rows, curlHasIxcListar: curl.includes('ixcsoft: listar') };
  });

  // DELETE sem body
  await page.goto('http://localhost:4173/#/request/cliente-deletar');
  await page.waitForSelector('.page-header h1');
  await page.waitForTimeout(250);
  const del = await page.evaluate(() => {
    const kv = Array.from(document.querySelectorAll('.kv dt')).map((dt) => dt.textContent + '=' + dt.nextElementSibling.textContent.trim());
    const curl = Array.from(document.querySelectorAll('.code-block code')).map((c) => c.textContent).join('\n');
    return { kv, curlHasIxcExcluir: curl.includes('ixcsoft: excluir') };
  });

  return { post, get, del };
}
