import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

public class App {
 
    public static void main(String[] args) throws Exception {
        Path file = Path.of("/usr/src/app/files/log.txt");
        HttpServer server = HttpServer.create(new InetSocketAddress(8080), 0);
        HttpClient client = HttpClient.newHttpClient();
        Path infoFile = Path.of("/usr/src/app/config/information.txt");
        server.createContext("/", exchange -> {
            List<String> logLines = Files.exists(file) ? Files.readAllLines(file) : List.of();
            String fileContent = Files.exists(infoFile) ? Files.readString(infoFile).trim() : "No information file";
            String pingPongCount;
            try {
                HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(System.getenv("URI_PINGPONG") + "/count"))
                .build();
            pingPongCount = client.send(request, HttpResponse.BodyHandlers.ofString()).body();
            } catch (Exception e) {
                System.err.println("Error fetching ping-pong count: " + e.getMessage());
                pingPongCount = "0";
            }
            String greeting;
            try {
                HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(System.getenv("URI_GREETER")))
                .timeout(Duration.ofSeconds(2))
                .build();
            greeting = client.send(request, HttpResponse.BodyHandlers.ofString()).body();
            } catch (Exception e) {
                System.err.println("Error fetching greeting: " + e.getMessage());
                greeting = "no greeting";
            }

            String uuidFromLog = logLines.size() > 0 ? logLines.get(logLines.size() - 1) : "No log entries yet";
            String response = "file content: " + fileContent
                + "\nenv variable: MESSAGE=" + System.getenv("MESSAGE")
                + "\n" + uuidFromLog
                + "\nPing-Pongs: " + pingPongCount
                + "\ngreetings: " + greeting;
            exchange.sendResponseHeaders(200, response.getBytes().length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(response.getBytes());
            }
        });
        server.createContext("/healthz", exchange -> {
            int status;
            try {
                HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(System.getenv("URI_PINGPONG") + "/count"))
                .timeout(Duration.ofSeconds(2))
                .build();
            status = client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode() == 200 ? 200 : 503;
            } catch (Exception e) {
                status = 503;
            }
            exchange.sendResponseHeaders(status, -1);
            exchange.close();
        });
        server.start();
    }
}
