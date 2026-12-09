export function memoryBucket() {
  const objects = new Map();
  return {
    async put(key,body,options={}) {
      if (options.onlyIf?.get('If-None-Match')==='*' && objects.has(key)) return null;
      const object = {body,customMetadata:options.customMetadata,httpMetadata:options.httpMetadata};
      objects.set(key,object); return object;
    },
    async head(key) { return objects.get(key); },
    async get(key) { return objects.get(key); },
    async delete(keys) { for (const key of [keys].flat()) objects.delete(key); },
    async list({prefix,limit}) { return {objects:[...objects.keys()].filter(k=>k.startsWith(prefix)).sort().slice(0,limit).map(key=>({key}))}; }
  };
}
