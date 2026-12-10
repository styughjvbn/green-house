package com.greenhouse.backend.sales.auction.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.greenhouse.backend.common.exception.NotFoundException;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class LocalFaxOriginalImageSourceTest {

  private static final String DOCUMENT_ID = "a".repeat(64);
  private static final String RELATIVE_PATH = DOCUMENT_ID + "/fax.tiff";

  @TempDir Path root;

  @Test
  void rendersOnlyTheRequestedPageFromAMultiPageFax() throws IOException {
    writeFax(Files.createDirectories(root.resolve(DOCUMENT_ID)).resolve("fax.tiff"));
    var source = new LocalFaxOriginalImageSource(root.toString());

    var first = source.read(DOCUMENT_ID, RELATIVE_PATH, 1);
    var second = source.read(DOCUMENT_ID, RELATIVE_PATH, 2);

    assertThat(second.pageCount()).isEqualTo(2);
    assertThat(second.width()).isEqualTo(20);
    assertThat(second.height()).isEqualTo(12);
    assertThat(first.width()).isEqualTo(10);
    var png = ImageIO.read(new ByteArrayInputStream(second.png()));
    assertThat(png.getWidth()).isEqualTo(20);
    assertThat(png.getRGB(1, 1)).isEqualTo(0xffffffff);
    assertThatThrownBy(() -> source.read(DOCUMENT_ID, RELATIVE_PATH, 3))
        .isInstanceOf(NotFoundException.class);
  }

  @Test
  void rejectsMissingOrUnrelatedSources() throws IOException {
    var source = new LocalFaxOriginalImageSource(root.toString());
    assertThatThrownBy(() -> source.read(DOCUMENT_ID, RELATIVE_PATH, 1))
        .isInstanceOf(NotFoundException.class);
    assertThatThrownBy(() -> source.read(DOCUMENT_ID, "../fax.tiff", 1))
        .isInstanceOf(NotFoundException.class);
    assertThatThrownBy(() -> source.read("b".repeat(64), RELATIVE_PATH, 1))
        .isInstanceOf(NotFoundException.class);
    assertThatThrownBy(() -> source.read(DOCUMENT_ID, RELATIVE_PATH, 0))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () -> new LocalFaxOriginalImageSource("").read(DOCUMENT_ID, RELATIVE_PATH, 1))
        .isInstanceOf(NotFoundException.class);

    var folder = Files.createDirectories(root.resolve(DOCUMENT_ID));
    var image = root.resolve("other.tiff");
    writeFax(image);
    Files.createSymbolicLink(folder.resolve("fax.tiff"), image);
    assertThatThrownBy(() -> source.read(DOCUMENT_ID, RELATIVE_PATH, 1))
        .isInstanceOf(NotFoundException.class);
  }

  private static void writeFax(Path file) throws IOException {
    var first = new BufferedImage(10, 12, BufferedImage.TYPE_BYTE_BINARY);
    var second = new BufferedImage(20, 12, BufferedImage.TYPE_BYTE_BINARY);
    second.setRGB(1, 1, 0xffffffff);
    var writer = ImageIO.getImageWritersByFormatName("TIFF").next();
    try (var output = ImageIO.createImageOutputStream(file.toFile())) {
      writer.setOutput(output);
      var compression = writer.getDefaultWriteParam();
      compression.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
      compression.setCompressionType("CCITT T.6");
      writer.prepareWriteSequence(null);
      writer.writeToSequence(new IIOImage(first, null, null), compression);
      writer.writeToSequence(new IIOImage(second, null, null), compression);
      writer.endWriteSequence();
    } finally {
      writer.dispose();
    }
  }
}
