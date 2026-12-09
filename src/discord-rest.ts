import { DefaultRestOptions, type RESTOptions } from 'discord.js';

/**
 * Requêtes REST de discord.js, pièces jointes comprises.
 *
 * Deux copies d'undici cohabitent dans le processus : la 6.x de discord.js
 * (`@discordjs/rest`) et la 8.x du projet (webhooks sortants). En se chargeant,
 * undici 8 remplace le dispatcher global que la copie 6 partage avec lui (le
 * symbole `undici.globalDispatcher.1`) par une enveloppe autour de son propre
 * `Agent`. Depuis undici 8.14, cet `Agent` refuse tout `FormData` qu'il n'a pas
 * créé lui-même ; or discord.js construit ses pièces jointes avec le
 * `FormData` de Node. Résultat : chaque réponse portant une image (`/farm`,
 * `/animals`…) échouait sur « body must be a FormData created by this undici
 * package instance », alors que les messages sans fichier passaient.
 *
 * On encode donc le multipart ici, en octets, avant de passer la main à la
 * stratégie par défaut : des octets traversent n'importe quelle copie
 * d'undici. Les requêtes sans fichier ne sont pas touchées.
 */
export const discordMakeRequest: RESTOptions['makeRequest'] = async (url, init) => {
  if (!(init.body instanceof FormData)) return DefaultRestOptions.makeRequest(url, init);

  const encoded = new Response(init.body);
  const headers = new Headers(init.headers);
  headers.set('content-type', encoded.headers.get('content-type') ?? 'multipart/form-data');
  return DefaultRestOptions.makeRequest(url, {
    ...init,
    headers: Object.fromEntries(headers),
    body: new Uint8Array(await encoded.arrayBuffer()),
  });
};
