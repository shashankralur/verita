from threading import Lock

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL = "Qwen/Qwen2.5-0.5B-Instruct"
DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"

# Loaded once, when the backend starts
tokenizer = AutoTokenizer.from_pretrained(MODEL)
model = AutoModelForCausalLM.from_pretrained(MODEL).to(DEVICE)
lock = Lock()


def summarize(diff):
    """Explain one commit's change to the clicked lines only."""
    messages = [
        {"role": "system", "content": "Explain in one short sentence what changed in the code. "
                                      "Lines starting with - are old, + are new. Do not guess reasons."},
        {"role": "user", "content": diff},
    ]
    inputs = tokenizer.apply_chat_template(
        messages, add_generation_prompt=True, return_dict=True, return_tensors="pt"
    ).to(DEVICE)

    with lock:
        output = model.generate(**inputs, max_new_tokens=60, do_sample=False)

    new_tokens = output[0][inputs["input_ids"].shape[1]:]
    return tokenizer.decode(new_tokens, skip_special_tokens=True).strip()
