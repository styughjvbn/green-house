package com.greenhouse.backend.sales.auction.integration;

import com.greenhouse.backend.common.exception.NotFoundException;
import com.greenhouse.backend.sales.auction.application.port.out.FaxOriginalImageSource;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class LocalFaxOriginalImageSource implements FaxOriginalImageSource {

  private static final Pattern DOCUMENT_ID = Pattern.compile("[a-f0-9]{64}");
  private static final int MAX_PAGES = 30;
  private static final long MAX_PIXELS = 25_000_000;
  private static final long MAX_FILE_BYTES = 32L * 1024 * 1024;

  private final Path root;

  public LocalFaxOriginalImageSource(
      @Value("${sales.auction.fax.originals-root:}") String configuredRoot) {
    root = configuredRoot.isBlank() ? null : Path.of(configuredRoot);
  }

  @Override
  public Page read(String documentId, String originalPath, int page) {
    if (page < 1 || page > MAX_PAGES) {
      throw new IllegalArgumentException("팩스 페이지 번호는 1~30이어야 합니다.");
    }
    if (root == null) {
      throw new NotFoundException("팩스 원본 저장소가 연결되지 않았습니다.");
    }
    if (documentId == null
        || !DOCUMENT_ID.matcher(documentId).matches()
        || !((documentId + "/fax.tif").equals(originalPath)
            || (documentId + "/fax.tiff").equals(originalPath))) {
      throw new NotFoundException("이 경매 결과에 연결된 팩스 사진이 없습니다.");
    }

    try {
      var path = root.toRealPath().resolve(originalPath);
      if (!path.equals(path.toRealPath()) || !Files.isRegularFile(path)) {
        throw new NotFoundException("팩스 원본 파일을 찾을 수 없습니다.");
      }
      if (Files.size(path) > MAX_FILE_BYTES) {
        throw unreadable();
      }
      return readPage(path, page);
    } catch (NoSuchFileException exception) {
      throw new NotFoundException("팩스 원본 파일을 찾을 수 없습니다.");
    } catch (IOException exception) {
      throw unreadable();
    }
  }

  private static Page readPage(Path path, int page) throws IOException {
    var readers = ImageIO.getImageReadersByFormatName("TIFF");
    if (!readers.hasNext()) {
      throw unreadable();
    }
    var reader = readers.next();
    try (var input = ImageIO.createImageInputStream(path.toFile())) {
      if (input == null || !reader.getOriginatingProvider().canDecodeInput(input)) {
        throw unreadable();
      }
      reader.setInput(input);
      int pages = reader.getNumImages(true);
      if (page > pages) {
        throw new NotFoundException("팩스 원본에서 요청한 페이지를 찾을 수 없습니다.");
      }
      int index = page - 1;
      int width = reader.getWidth(index);
      int height = reader.getHeight(index);
      if (pages > MAX_PAGES || (long) width * height > MAX_PIXELS) {
        throw unreadable();
      }
      var image = reader.read(index);
      try (var output = new ByteArrayOutputStream()) {
        if (!ImageIO.write(image, "PNG", output)) {
          throw unreadable();
        }
        return new Page(pages, width, height, output.toByteArray());
      } finally {
        image.flush();
      }
    } finally {
      reader.dispose();
    }
  }

  private static NotFoundException unreadable() {
    return new NotFoundException("팩스 원본 사진을 열 수 없습니다.");
  }
}
