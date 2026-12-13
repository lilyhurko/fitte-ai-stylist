const { prisma } = require("../config/prisma");
const { isNonOutfitItem } = require("../outfitEngine");
const { participantView } = require("../services/comparisonService");

const getHistory = async (req, res, next) => {
  try {
    const userId = req.user.userId;
    const [history, allClothes] = await Promise.all([
      prisma.analysis.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        include: {
          recommendations: {
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      }),
      prisma.cloth.findMany({ where: { userId } }),
    ]);
    const clothes = allClothes.filter((cloth) => !isNonOutfitItem(cloth));
    const clothesMap = new Map(clothes.map((cloth) => [cloth.id, cloth]));
    res.json(history.map((item) => participantView(item, clothesMap)));
  } catch (error) {
    error.publicMessage = "Nie udało się pobrać historii.";
    next(error);
  }
};

module.exports = { getHistory };
