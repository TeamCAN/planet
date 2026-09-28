package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import java.util.zip.CRC32;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.ObjectMapper;

class SnowWorldStateTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void serverBrushMatchesClientReferenceAndDeduplicates() throws Exception {
        SnowWorldState world = new SnowWorldState();
        double coordinate = 288.6751345948129;
        var position = new SnowWorldState.Point(-coordinate, coordinate, coordinate);
        var trail = mapper.valueToTree(Map.of(
            "id", "one", "from", position, "to", position, "radius", 2.0));

        var applied = world.apply("player", trail, position);
        assertThat(applied).isNotNull();
        assertThat(applied.revisions()).containsEntry(0, 1L);
        assertThat(world.apply("player", trail, position).duplicate()).isTrue();
        assertThat(world.snapshot(0).get("revision")).isEqualTo(1L);

        String base64 = (String) world.snapshot(0).get("data");
        byte[] bytes;
        try (var zip = new GZIPInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(base64)))) {
            bytes = zip.readAllBytes();
        }
        int changed = 0;
        int sum = 0;
        for (byte value : bytes) {
            if ((value & 255) != 255) {
                changed++;
                sum += value & 255;
            }
        }
        assertThat(bytes).hasSize(1024 * 1024);
        assertThat(changed).isEqualTo(35);
        assertThat(sum).isEqualTo(508);
        CRC32 checksum = new CRC32();
        checksum.update(bytes);
        assertThat(checksum.getValue()).isEqualTo(1829479809L);
    }

    @Test
    void rejectsInvalidTrailBeforeChangingWorld() {
        SnowWorldState world = new SnowWorldState();
        var position = new SnowWorldState.Point(0, 500, 0);
        var invalid = mapper.valueToTree(Map.of(
            "id", "invalid", "from", position, "to", position, "radius", 90.0));
        assertThat(world.apply("player", invalid, position)).isNull();
        assertThat(world.snapshot(0).get("allSnow")).isEqualTo(true);
    }

    @Test
    void acceptsLargeTrailAboveOldRadiusAndHeightLimits() {
        SnowWorldState world = new SnowWorldState();
        var position = new SnowWorldState.Point(32, 610, 0);
        var trail = mapper.valueToTree(Map.of(
            "id", "giant", "from", position, "to", position, "radius", 32.0));

        var applied = world.apply("player", trail, position);
        assertThat(applied).isNotNull();
        assertThat(applied.revisions()).isNotEmpty();
    }

    @Test
    void acceptsLargeSnowballMovementWithinClientContinuityLimit() {
        SnowWorldState world = new SnowWorldState();
        var from = new SnowWorldState.Point(-20, 524, 0);
        var to = new SnowWorldState.Point(20, 524, 0);
        var trail = mapper.valueToTree(Map.of(
            "id", "wide-step", "from", from, "to", to, "radius", 24.0));

        assertThat(world.apply("player", trail, to).revisions()).isNotEmpty();
    }

    @Test
    void brushCrossesSharedFaceBoundary() throws Exception {
        SnowWorldState world = new SnowWorldState();
        var point = new SnowWorldState.Point(-404.50849718747367, 250, 154.50849718747372);
        var trail = mapper.valueToTree(Map.of(
            "id", "edge", "from", point, "to", point, "radius", 2.0));
        var applied = world.apply("player", trail, point);
        assertThat(applied.revisions()).containsEntry(0, 1L).containsEntry(4, 1L);
        for (int chunkId : new int[] {0, 4}) {
            String data = (String) world.snapshot(chunkId).get("data");
            byte[] bytes;
            try (var zip = new GZIPInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(data)))) {
                bytes = zip.readAllBytes();
            }
            int changed = 0;
            int sum = 0;
            for (byte value : bytes) {
                if ((value & 255) != 255) { changed++; sum += value & 255; }
            }
            assertThat(changed).isEqualTo(21);
            assertThat(sum).isEqualTo(264);
            CRC32 checksum = new CRC32();
            checksum.update(bytes);
            assertThat(checksum.getValue()).isEqualTo(chunkId == 0 ? 1707419476L : 1858571217L);
        }
    }

    @Test
    void hillRestoreAndLaterTrailShareChunkRevision() throws Exception {
        SnowWorldState world = new SnowWorldState();
        var point = new SnowWorldState.Point(-404.50849718747367, 250, 154.50849718747372);
        assertThat(world.restoreAreas(List.of(new SnowWorldState.RestoreArea(point, 2.0)))).isEmpty();
        assertThat(world.snapshot(0).get("allSnow")).isEqualTo(true);
        var trail = mapper.valueToTree(Map.of(
            "id", "before", "from", point, "to", point, "radius", 2.0));
        assertThat(world.apply("player", trail, point).revisions()).containsEntry(0, 1L).containsEntry(4, 1L);

        var restored = world.restoreAreas(List.of(new SnowWorldState.RestoreArea(point, 2.0)));
        assertThat(restored).containsEntry(0, 2L).containsEntry(4, 2L);
        for (int chunkId : new int[] {0, 4}) {
            assertThat(world.snapshot(chunkId).get("allSnow")).isNull();
            assertThat(world.snapshot(chunkId).get("revision")).isEqualTo(2L);
            String data = (String) world.snapshot(chunkId).get("data");
            try (var zip = new GZIPInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(data)))) {
                int remainingCarved = 0;
                for (byte value : zip.readAllBytes()) if ((value & 255) != 255) remainingCarved++;
                assertThat(remainingCarved).isZero();
            }
        }

        var later = mapper.valueToTree(Map.of(
            "id", "after", "from", point, "to", point, "radius", 2.0));
        assertThat(world.apply("player", later, point).revisions()).containsEntry(0, 3L).containsEntry(4, 3L);
    }
}
