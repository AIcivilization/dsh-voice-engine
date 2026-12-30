// 下载时只接受这些固定版本和 SHA-256，不从远程加载模型代码。
function model(name, revision, files) {
  const repo = 'mlx-community/' + name
  const sources = ['https://huggingface.co', 'https://hf-mirror.com'].map(host => host + '/' + repo + '/resolve/' + revision + '/')
  return { repo, revision, sources, files, size: files.reduce((n, f) => n + f.size, 0) }
}

export const MOSS = model('MOSS-TTS-Nano-100M', '229a9c51bb0ffff6fd0dbe53b5bf0c441e438a79', [
  { name: 'README.md', size: 9847, sha256: 'f3265bf44604b8e79a79e3dff88f4332c2acc23961dcfffa5dea023b4af387e5' },
  { name: 'config.json', size: 5238, sha256: 'f947eb159bd7a2dfd3b8bad73cc0d2e33de6064b2610f6591d8be1aab540e869' },
  { name: 'model.safetensors', size: 284973717, sha256: '0f095f69dc16b42ddfe4d56d925b454b0acd77df63fec274edceaade69154817' },
  { name: 'special_tokens_map.json', size: 552, sha256: '358c249e2fb29060c6b73157d428853b0c48710deffc8ee670ab1013880946c9' },
  { name: 'tokenizer.model', size: 470897, sha256: 'c353ee1479b536bf414c1b247f5542b6607fb8ae91320e5af1781fee200fddff' },
  { name: 'tokenizer_config.json', size: 1140, sha256: '2e00db82fd2ba8020e7263a25f31bb8ec6c5cefbfe0b5e0bbd4723ae874d1be1' },
])

export const TOKENIZER = model('MOSS-Audio-Tokenizer-Nano', 'edccdfd96d5c21f1c078338a98d738b9a6bf6917', [
  { name: 'README.md', size: 8619, sha256: 'e5d3cbc53fbb8fafd27a215b74b9012b07e1035b7ce986e03f706dbf14aaed89' },
  { name: 'config.json', size: 7385, sha256: 'b38892f8ba00efc18af2ad9eca999c7603f871548c2e7f99258cb1cefc70ee06' },
  { name: 'model.safetensors', size: 43983139, sha256: '0f9ac6252413c515c92620ac3a99096cad237a9606735860af3a13eb450cbfdf' },
])

export const VOX = model('VoxCPM2-4bit', 'dc9e5c187858da5f4a13dc4c247e297339216381', [
  { name: 'README.md', size: 2206, sha256: '335e9c23fc33613d8266381b5518d208f2eb29d54f5cd4de15fe1cf91eed5bc0' },
  { name: 'config.json', size: 5332, sha256: '91bff6db1be27bc0f4f2a287cca7a8fbb8b1d7a0b026a5dc4a71bc5f2f1ddcfb' },
  { name: 'model.safetensors', size: 2297215329, sha256: '25bddc99a7cc6d28214f12dd676ed0afa9b0a805d6477f85c275bb113cb8acee' },
  { name: 'special_tokens_map.json', size: 1632, sha256: '068594063e37662c02b21acf42ebb334ef6a74fb810e68a2368f88f08351de76' },
  { name: 'tokenizer.json', size: 3676772, sha256: 'f8984687e4a92a3503d521396d454b7d68e9fdaab2a0288eb3536c7c1aa4bc20' },
  { name: 'tokenizer_config.json', size: 4952, sha256: '466575c55f0cf49530666c2e46ed14f26237dbd227ba7f4bb3bbec93df90edfc' },
])
