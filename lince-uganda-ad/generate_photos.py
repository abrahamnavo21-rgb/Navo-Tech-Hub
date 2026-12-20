import torch, sys, os
from diffusers import AutoPipelineForText2Image
pipe = AutoPipelineForText2Image.from_pretrained("stabilityai/sdxl-turbo", torch_dtype=torch.bfloat16, variant="fp16")
pipe.set_progress_bar_config(disable=True)
STYLE = ", realistic photo, natural light, sharp focus, 35mm photograph, no text"
MAYA = "a Ugandan woman in her 30s with short natural afro hair, wearing a navy blue blazer over a white top"
FAVOR = "a young Ugandan woman with her hair in a neat top bun, wearing a coral pink polo shirt"
FAITH = "a young Ugandan woman wearing a green head wrap and a bright yellow apron over a white t-shirt"
SARAH = "a young Ugandan woman with long braids wearing a teal dress"
SHOP = "a bright modern underwear and vest clothing shop in Kampala, shelves of neatly folded underwear packs"
P = {
 "maya": f"portrait of {MAYA}, smiling at the camera, standing at the shop counter in {SHOP}",
 "team": f"three Ugandan women shop staff standing together smiling at the camera in {SHOP}: one in a navy blazer, one in a coral pink polo shirt, one in a yellow apron with a green head wrap",
 "favor": f"portrait of {FAVOR}, smiling at the camera, standing beside a display table of folded underwear in {SHOP}",
 "faith": f"portrait of {FAITH}, smiling at the camera in a stockroom with shelves full of cardboard boxes",
 "shop": f"empty interior of {SHOP}, wide shot, no people",
 "product": "neatly folded soft cotton men's and women's underwear and vests stacked on a clean wooden table, product photography, soft light",
 "phone": "close-up of a hand holding a smartphone in a bright Kampala street, blurred background",
 "story1": f"{SARAH} walking into {SHOP}, smiling, looking at her smartphone",
 "story2": f"{FAVOR} helping {SARAH} choose folded underwear packs at a display table in {SHOP}",
 "story3": f"{FAITH} carrying a cardboard box out of a stockroom, smiling",
 "story4": f"{MAYA} at the shop counter handing a shopping bag to {SARAH}, both smiling, in {SHOP}",
 "story5": f"{SARAH} smiling and holding a shopping bag on a sunny street in Kampala, Uganda, happy",
 "end": f"three Ugandan women shop staff waving happily at the camera at the entrance of a clothing shop in Kampala: one in a navy blazer, one in a coral pink polo shirt, one in a yellow apron with a green head wrap",
}
os.makedirs("img", exist_ok=True)
for k, pr in P.items():
    for seed in (11, 23):
        f = f"img/{k}_{seed}.png"
        if os.path.exists(f): continue
        pipe(prompt=pr + STYLE, num_inference_steps=2, guidance_scale=0.0, width=576, height=704,
             generator=torch.Generator().manual_seed(seed)).images[0].save(f)
        print(f, flush=True)
