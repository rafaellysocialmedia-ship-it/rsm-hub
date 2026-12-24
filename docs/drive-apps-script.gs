/**
 * RSM Hub — criação das pastas do cliente no Google Drive.
 *
 * Roda na conta Google da Rafa (Apps Script). O RSM Hub chama este script com o
 * nome do cliente e ele monta, dentro de "01. CLIENTES SOCIAL MEDIA":
 *
 *   <Cliente>/
 *     01. DOCUMENTOS
 *     02. IDENTIDADE VISUAL
 *     03. MATERIAIS DO CLIENTE
 *     04. CRIATIVOS/<ano>/<mês>/Feed · Stories · Vídeos editados
 *     05. CAMPANHAS
 *     06. RELATÓRIOS
 *     07. REUNIÕES E ALINHAMENTOS
 *     08. ARQUIVO
 *
 * Pode ser chamado mais de uma vez: o que já existe é reaproveitado, nada é
 * duplicado nem apagado.
 *
 * Instalação: Implantar › Nova implantação › App da Web, "Executar como: Eu",
 * "Quem pode acessar: Qualquer pessoa". Em Configurações do projeto ›
 * Propriedades do script, criar RSM_SECRET com o mesmo valor do segredo
 * DRIVE_SCRIPT_SECRET do Cloudflare.
 */

var PARENT_ID = '1UY-pDbJV4IjIhKC352mGd17Xd7ezjfC-'; // 01. CLIENTES SOCIAL MEDIA

var TOP = [
  '01. DOCUMENTOS',
  '02. IDENTIDADE VISUAL',
  '03. MATERIAIS DO CLIENTE',
  '04. CRIATIVOS',
  '05. CAMPANHAS',
  '06. RELATÓRIOS',
  '07. REUNIÕES E ALINHAMENTOS',
  '08. ARQUIVO',
];
var MONTHS = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO',
  'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
var KINDS = ['Feed', 'Stories', 'Vídeos editados'];

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function child(parent, name) {
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return { folder: it.next(), created: false };
  return { folder: parent.createFolder(name), created: true };
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var secret = PropertiesService.getScriptProperties().getProperty('RSM_SECRET');
    if (!secret || body.secret !== secret) return reply({ ok: false, error: 'unauthorized' });

    var name = String(body.clientName || '').replace(/[\\/]/g, '-').trim();
    if (!name || name.length > 120) return reply({ ok: false, error: 'invalid_name' });
    var year = Number(body.year);
    var months = (body.months || []).map(Number).filter(function (m) { return m >= 1 && m <= 12; });
    if (!(year >= 2020 && year <= 2100) || months.length === 0) return reply({ ok: false, error: 'invalid_period' });

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var root = child(DriveApp.getFolderById(PARENT_ID), name);
      var made = root.created ? 1 : 0;
      var creatives = null;
      TOP.forEach(function (t) {
        var r = child(root.folder, t);
        if (r.created) made++;
        if (t === '04. CRIATIVOS') creatives = r.folder;
      });
      var y = child(creatives, String(year));
      if (y.created) made++;
      months.forEach(function (m) {
        var mf = child(y.folder, (m < 10 ? '0' + m : String(m)) + '. ' + MONTHS[m - 1]);
        if (mf.created) made++;
        KINDS.forEach(function (k) { if (child(mf.folder, k).created) made++; });
      });
      return reply({
        ok: true,
        id: root.folder.getId(),
        url: 'https://drive.google.com/drive/folders/' + root.folder.getId(),
        existed: !root.created,
        created: made,
      });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return reply({ ok: false, error: 'script_error', detail: String(err && err.message || err).slice(0, 300) });
  }
}

/** Teste manual no editor: cria (ou completa) a pasta "TESTE RSM Hub". */
function testar() {
  var r = doPost({ postData: { contents: JSON.stringify({
    secret: PropertiesService.getScriptProperties().getProperty('RSM_SECRET'),
    clientName: 'TESTE RSM Hub', year: 2026, months: [12],
  }) } });
  Logger.log(r.getContent());
}
