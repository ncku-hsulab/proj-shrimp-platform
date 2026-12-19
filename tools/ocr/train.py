# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.5.3", "torch==2.14.0"]
# ///
"""Train the boxed digit recognizer. No field records, images or network input."""
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as fn

DIGEST = "731c5ac602752760c8e48fbffcf8c3b850d9dc2a2aedcf2cc48468fc17b673d1"


def augment(x: torch.Tensor) -> torch.Tensor:
    # Printed boxes change the slant and width of digits. Mix pen widths, mild
    # tilt and shifts, with the original centered examples in each epoch.
    n = len(x)
    jitter = torch.randn(n, 2, 3, device=x.device).clamp(-2, 2)
    jitter[:, :, :2] *= 0.10
    jitter[:, :, 2] *= 0.065
    jitter[:, 0, 0] += 1
    jitter[:, 1, 1] += 1
    grid = fn.affine_grid(jitter, x.shape, align_corners=False)
    x = fn.grid_sample(x, grid, align_corners=False)
    strength = torch.rand(n, 1, 1, 1, device=x.device) * 1.35 - 0.77
    x += (fn.max_pool2d(x, 3, 1, 1) - x) * strength.clamp_min(0)
    x += (-fn.max_pool2d(-x, 3, 1, 1) - x) * (-strength).clamp_min(0)
    return x.clamp(0, 1)


def train(path: Path, output: Path) -> None:
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Use the unmodified Keras mnist.npz")
    torch.manual_seed(1729)
    torch.set_num_threads(4)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    data = np.load(path, allow_pickle=False)

    def dataset(name: str) -> tuple[torch.Tensor, torch.Tensor]:
        images = torch.tensor(data["x_" + name], device=device, dtype=torch.float32)
        labels = torch.tensor(data["y_" + name], device=device, dtype=torch.long)
        return images.unsqueeze(1) / 255, labels

    x, y = dataset("train")
    model = nn.Sequential(
        nn.Conv2d(1, 12, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(12, 20, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(20, 24, 3, padding=1), nn.ReLU(), nn.Flatten(),
        nn.Dropout(0.2), nn.Linear(24 * 7 * 7, 40), nn.ReLU(),
        nn.Dropout(0.15), nn.Linear(40, 10),
    ).to(device)
    epochs = 26
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.003)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        optimizer, max_lr=0.003, epochs=epochs,
        steps_per_epoch=(len(x) + 255) // 256, pct_start=0.16,
    )
    for epoch in range(epochs):
        loss_total = torch.zeros((), device=device)
        for ids in torch.randperm(len(x), device=device).split(256):
            logits = model(augment(x[ids]))
            loss = fn.cross_entropy(logits, y[ids])
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            optimizer.step()
            scheduler.step()
            loss_total += loss.detach() * len(ids)
        print(epoch + 1, "training loss", round(loss_total.item() / len(x), 5), flush=True)
    with torch.no_grad():
        model.eval()
        test, labels = dataset("test")
        logits = torch.cat([model(part) for part in test.split(512)])
        correct = (logits.argmax(dim=1) == labels).sum().item()
        print(f"Isolated MNIST test digits: {correct}/{len(labels)}")
        weights = torch.cat([p.flatten() for p in model.parameters()]).cpu().numpy()
        output.write_bytes(weights.astype("<f4").tobytes())
        print(output, len(weights), hashlib.sha256(output.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mnist", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    train(args.mnist, args.output)
