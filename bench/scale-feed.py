# Downloads one file of a public chat collection and prints what the person typed in each chat. See scale.mjs.
import json
import os
import sys
import urllib.request

import pyarrow.parquet as parquet

repo, name = sys.argv[1:3]
path = f'part-{os.getpid()}.parquet'
try:
    urllib.request.urlretrieve(f'https://huggingface.co/datasets/{repo}/resolve/main/{name}', path)
    for batch in parquet.ParquetFile(path).iter_batches(400, columns=['conversation', 'language']):
        for chat in batch.to_pylist():
            typed = [turn['content'] for turn in chat['conversation'] if turn['role'] == 'user' and turn['content']]
            print(json.dumps({'l': chat['language'], 'm': typed}))
finally:
    if os.path.exists(path):
        os.remove(path)
