-- CreateTable
CREATE TABLE `Category` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `Category_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Album` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `Album_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Song` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(191) NOT NULL,
    `artist` VARCHAR(191) NOT NULL,
    `releaseYear` INTEGER NOT NULL,
    `youtubeId` VARCHAR(191) NULL,
    `youtubeVerifiedAt` DATETIME(3) NULL,
    `youtubeRejectedIds` VARCHAR(191) NULL,
    `albumId` INTEGER NULL,
    `audioUrl` TEXT NULL,
    `startTime` INTEGER NOT NULL DEFAULT 0,
    `lastPlayed` DATETIME(3) NULL,
    `categoryId` INTEGER NOT NULL,

    INDEX `Song_categoryId_idx`(`categoryId`),
    INDEX `Song_lastPlayed_idx`(`lastPlayed`),
    INDEX `Song_albumId_idx`(`albumId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Room` (
    `code` VARCHAR(191) NOT NULL,
    `hostId` VARCHAR(191) NOT NULL,
    `hostName` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL,
    `clipSeconds` INTEGER NOT NULL,
    `categoryId` INTEGER NULL,
    `categoryName` VARCHAR(191) NULL,
    `targetCards` INTEGER NOT NULL,
    `currentPlayerId` VARCHAR(191) NULL,
    `winnerId` VARCHAR(191) NULL,
    `activeRoundId` VARCHAR(191) NULL,

    INDEX `Room_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomPlayer` (
    `id` VARCHAR(191) NOT NULL,
    `roomCode` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `isHost` BOOLEAN NOT NULL DEFAULT false,
    `joinedAt` DATETIME(3) NOT NULL,
    `seat` INTEGER NOT NULL,
    `tokens` INTEGER NOT NULL DEFAULT 0,

    INDEX `RoomPlayer_roomCode_idx`(`roomCode`),
    UNIQUE INDEX `RoomPlayer_roomCode_seat_key`(`roomCode`, `seat`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TimelineEntry` (
    `id` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `position` INTEGER NOT NULL,
    `songId` INTEGER NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `artist` VARCHAR(191) NOT NULL,
    `releaseYear` INTEGER NOT NULL,
    `categoryName` VARCHAR(191) NOT NULL,
    `addedAt` DATETIME(3) NOT NULL,

    INDEX `TimelineEntry_playerId_position_idx`(`playerId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomUsedSong` (
    `roomCode` VARCHAR(191) NOT NULL,
    `songId` INTEGER NOT NULL,
    `usedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`roomCode`, `songId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomRound` (
    `id` VARCHAR(191) NOT NULL,
    `roomCode` VARCHAR(191) NOT NULL,
    `phase` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `startedAt` DATETIME(3) NOT NULL,
    `clipEndedAt` DATETIME(3) NULL,
    `revealedAt` DATETIME(3) NULL,
    `scoredAt` DATETIME(3) NULL,
    `placementPosition` INTEGER NULL,
    `placementSubmittedAt` DATETIME(3) NULL,
    `placementCorrect` BOOLEAN NULL,
    `songId` INTEGER NOT NULL,
    `songTitle` VARCHAR(191) NOT NULL,
    `songArtist` VARCHAR(191) NOT NULL,
    `songReleaseYear` INTEGER NOT NULL,
    `songYoutubeId` VARCHAR(191) NOT NULL,
    `songStartTime` INTEGER NOT NULL,
    `songCategoryName` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RoomRound_roomCode_startedAt_idx`(`roomCode`, `startedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomRoundClaim` (
    `roundId` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`roundId`, `playerId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomRoundTokenAward` (
    `roundId` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`roundId`, `playerId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomRoundTokenPlacement` (
    `id` VARCHAR(191) NOT NULL,
    `roundId` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `position` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL DEFAULT 0,
    `placedAt` DATETIME(3) NOT NULL,
    `yearGuess` INTEGER NULL,

    INDEX `RoomRoundTokenPlacement_roundId_position_idx`(`roundId`, `position`),
    INDEX `RoomRoundTokenPlacement_roundId_sequence_idx`(`roundId`, `sequence`),
    UNIQUE INDEX `RoomRoundTokenPlacement_roundId_playerId_key`(`roundId`, `playerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomRoundTokenDuel` (
    `id` VARCHAR(191) NOT NULL,
    `roundId` VARCHAR(191) NOT NULL,
    `position` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL DEFAULT 0,
    `winnerId` VARCHAR(191) NOT NULL,
    `cardWon` BOOLEAN NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RoomRoundTokenDuel_roundId_sequence_idx`(`roundId`, `sequence`),
    UNIQUE INDEX `RoomRoundTokenDuel_roundId_position_key`(`roundId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomRoundTokenDuelGuess` (
    `duelId` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `year` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RoomRoundTokenDuelGuess_duelId_sequence_idx`(`duelId`, `sequence`),
    PRIMARY KEY (`duelId`, `playerId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RoomRoundTokenResult` (
    `roundId` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `position` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL DEFAULT 0,
    `cardWon` BOOLEAN NOT NULL,
    `tokenWon` BOOLEAN NOT NULL,
    `duel` BOOLEAN NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RoomRoundTokenResult_roundId_position_idx`(`roundId`, `position`),
    INDEX `RoomRoundTokenResult_roundId_sequence_idx`(`roundId`, `sequence`),
    PRIMARY KEY (`roundId`, `playerId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Song` ADD CONSTRAINT `Song_albumId_fkey` FOREIGN KEY (`albumId`) REFERENCES `Album`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Song` ADD CONSTRAINT `Song_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomPlayer` ADD CONSTRAINT `RoomPlayer_roomCode_fkey` FOREIGN KEY (`roomCode`) REFERENCES `Room`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TimelineEntry` ADD CONSTRAINT `TimelineEntry_playerId_fkey` FOREIGN KEY (`playerId`) REFERENCES `RoomPlayer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomUsedSong` ADD CONSTRAINT `RoomUsedSong_roomCode_fkey` FOREIGN KEY (`roomCode`) REFERENCES `Room`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomRound` ADD CONSTRAINT `RoomRound_roomCode_fkey` FOREIGN KEY (`roomCode`) REFERENCES `Room`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomRoundClaim` ADD CONSTRAINT `RoomRoundClaim_roundId_fkey` FOREIGN KEY (`roundId`) REFERENCES `RoomRound`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomRoundTokenAward` ADD CONSTRAINT `RoomRoundTokenAward_roundId_fkey` FOREIGN KEY (`roundId`) REFERENCES `RoomRound`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomRoundTokenPlacement` ADD CONSTRAINT `RoomRoundTokenPlacement_roundId_fkey` FOREIGN KEY (`roundId`) REFERENCES `RoomRound`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomRoundTokenDuel` ADD CONSTRAINT `RoomRoundTokenDuel_roundId_fkey` FOREIGN KEY (`roundId`) REFERENCES `RoomRound`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomRoundTokenDuelGuess` ADD CONSTRAINT `RoomRoundTokenDuelGuess_duelId_fkey` FOREIGN KEY (`duelId`) REFERENCES `RoomRoundTokenDuel`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RoomRoundTokenResult` ADD CONSTRAINT `RoomRoundTokenResult_roundId_fkey` FOREIGN KEY (`roundId`) REFERENCES `RoomRound`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

