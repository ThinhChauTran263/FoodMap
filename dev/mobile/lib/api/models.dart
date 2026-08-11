/// Model khớp JSON của Go backend — nguồn sự thật: docs/04-api-contract-r1.md
library;

class Quan {
  final String id;
  final String name;
  final double lat;
  final double lng;
  final int? priceMin;
  final int? priceMax;
  final int? percentKhen; // null < 10 vote -> hiện "Mới"
  final int voteCount;
  final List<String> categorySlugs;
  final bool isOpen;
  final String status;
  final int? distanceM;
  final int? myVote;

  Quan({
    required this.id,
    required this.name,
    required this.lat,
    required this.lng,
    this.priceMin,
    this.priceMax,
    this.percentKhen,
    required this.voteCount,
    required this.categorySlugs,
    required this.isOpen,
    required this.status,
    this.distanceM,
    this.myVote,
  });

  /// Từ 1 Feature của GeoJSON (GET /restaurants?bbox=)
  factory Quan.fromFeature(Map<String, dynamic> f) {
    final props = f['properties'] as Map<String, dynamic>;
    final coords = (f['geometry'] as Map<String, dynamic>)['coordinates'] as List;
    return Quan(
      id: props['id'] as String,
      name: props['name'] as String,
      lng: (coords[0] as num).toDouble(),
      lat: (coords[1] as num).toDouble(),
      priceMin: props['price_min'] as int?,
      priceMax: props['price_max'] as int?,
      percentKhen: props['percent_khen'] as int?,
      voteCount: (props['vote_count'] as num?)?.toInt() ?? 0,
      categorySlugs: List<String>.from(props['category_slugs'] as List? ?? const []),
      isOpen: props['is_open'] as bool? ?? false,
      status: props['status'] as String? ?? 'active',
    );
  }

  /// Từ item của GET /restaurants/nearby
  factory Quan.fromNearby(Map<String, dynamic> j) => Quan(
        id: j['id'] as String,
        name: j['name'] as String,
        lat: (j['lat'] as num).toDouble(),
        lng: (j['lng'] as num).toDouble(),
        priceMin: j['price_min'] as int?,
        priceMax: j['price_max'] as int?,
        percentKhen: j['percent_khen'] as int?,
        voteCount: (j['vote_count'] as num?)?.toInt() ?? 0,
        categorySlugs: List<String>.from(j['category_slugs'] as List? ?? const []),
        isOpen: j['is_open'] as bool? ?? false,
        status: j['status'] as String? ?? 'active',
        distanceM: (j['distance_m'] as num?)?.toInt(),
        myVote: (j['my_vote'] as num?)?.toInt(),
      );
}

class VoteResult {
  final int? myVote;
  final int? percentKhen;
  final int voteCount;
  final int pointsAwarded;

  VoteResult({this.myVote, this.percentKhen, required this.voteCount, required this.pointsAwarded});

  factory VoteResult.fromJson(Map<String, dynamic> j) => VoteResult(
        myVote: (j['my_vote'] as num?)?.toInt(),
        percentKhen: j['percent_khen'] as int?,
        voteCount: (j['vote_count'] as num?)?.toInt() ?? 0,
        pointsAwarded: (j['points_awarded'] as num?)?.toInt() ?? 0,
      );
}

class AppUser {
  final String id;
  final String username;
  final int points;

  AppUser({required this.id, required this.username, required this.points});

  factory AppUser.fromJson(Map<String, dynamic> j) => AppUser(
        id: j['id'] as String,
        username: j['username'] as String,
        points: (j['points'] as num?)?.toInt() ?? 0,
      );
}
